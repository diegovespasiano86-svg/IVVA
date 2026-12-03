"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { escreverComIA, type RespostaIA } from "@/lib/ia-texto";
import { hojeSP } from "@/lib/crm-tarefas";
import { MOTIVOS_OP, type MotivoOp } from "@/lib/oportunidades";

async function sessao() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, tenants(nome)").eq("id", user.id).maybeSingle();
  if (!perfil) return null;
  return { supabase, userId: user.id, tenantId: perfil.tenant_id as string, negocio: (perfil.tenants as unknown as { nome: string } | null)?.nome ?? "" };
}

export type Historico = {
  compras: string[];
  atendimentos: string[];
  mensagens: string[];
  gasto: number;
  diasSemFalar: number | null;
};

async function lerHistorico(s: NonNullable<Awaited<ReturnType<typeof sessao>>>, contactId: string): Promise<Historico> {
  const [{ data: pedidos }, { data: agenda }, { data: pagos }, { data: conversas }] = await Promise.all([
    s.supabase.from("pedidos").select("itens, descricao, valor, criado_em, status").eq("contact_id", contactId).not("status", "in", "(cancelado,recusado)").order("criado_em", { ascending: false }).limit(10),
    s.supabase.from("appointments").select("servico, data_hora, status").eq("contact_id", contactId).neq("status", "cancelado").order("data_hora", { ascending: false }).limit(10),
    s.supabase.from("payments").select("valor_total").eq("contact_id", contactId).limit(200),
    s.supabase.from("conversations").select("id").eq("contact_id", contactId).order("updated_at", { ascending: false }).limit(1),
  ]);
  const conversa = conversas?.[0]?.id;
  const { data: msgs } = conversa
    ? await s.supabase.from("messages").select("remetente, conteudo, created_at").eq("conversation_id", conversa).order("created_at", { ascending: false }).limit(12)
    : { data: [] as { remetente: string; conteudo: string; created_at: string }[] };

  const nomeItens = (p: { itens: unknown; descricao: string | null }) => {
    const lista = Array.isArray(p.itens) ? (p.itens as { nome?: string; quantidade?: number }[]) : [];
    return lista.map((i) => i.nome).filter(Boolean).join(", ") || p.descricao || "pedido";
  };
  const datas = [msgs?.[0]?.created_at, pedidos?.[0]?.criado_em, agenda?.[0]?.data_hora].filter(Boolean).map((d) => new Date(d as string).getTime()).filter((t) => t <= Date.now());

  return {
    compras: (pedidos ?? []).map(nomeItens),
    atendimentos: (agenda ?? []).map((a) => a.servico).filter(Boolean) as string[],
    mensagens: (msgs ?? []).reverse().map((m) => `${m.remetente === "contato" ? "Cliente" : "Nós"}: ${String(m.conteudo ?? "").slice(0, 200)}`),
    gasto: (pagos ?? []).reduce((t, p) => t + Number(p.valor_total ?? 0), 0),
    diasSemFalar: datas.length ? Math.floor((Date.now() - Math.max(...datas)) / 86400000) : null,
  };
}

export async function historicoDoCliente(contactId: string): Promise<Historico | null> {
  const s = await sessao();
  return s && contactId ? lerHistorico(s, contactId) : null;
}

export async function preencherOportunidade(contactId: string, motivo: MotivoOp): Promise<RespostaIA> {
  const s = await sessao();
  if (!s) return { erro: "Entre novamente para continuar." };
  if (!(motivo in MOTIVOS_OP)) return { erro: "Escolha o tipo de oportunidade." };
  const { data: contato } = await s.supabase.from("contacts").select("nome").eq("id", contactId).maybeSingle();
  if (!contato) return { erro: "Escolha o cliente primeiro." };
  const [h, { data: catalogo }] = await Promise.all([lerHistorico(s, contactId), s.supabase.from("products").select("nome, preco, tipo, promocao").eq("ativo", true).neq("tipo", "insumo").limit(60)]);
  return escreverComIA(
    s.supabase,
    "oportunidade",
    "Você escreve UMA mensagem curta de WhatsApp (até 3 frases) em português do Brasil, em nome de um pequeno negócio. Sem markdown, sem aspas, sem assinatura. Use somente itens e preços do catálogo informado. Nunca invente desconto, preço, prazo ou fato que não esteja nos dados. Responda só com a mensagem.",
    JSON.stringify({ negocio: s.negocio, cliente: contato.nome, objetivo: MOTIVOS_OP[motivo], historico: h, catalogo }),
    300,
  );
}

export async function criarOportunidade(dados: { contactId: string; motivo: MotivoOp; mensagem: string; quando: "hoje" | "amanha" | "semana" }): Promise<{ erro?: string }> {
  const s = await sessao();
  if (!s) return { erro: "Entre novamente para continuar." };
  if (!dados.contactId || !(dados.motivo in MOTIVOS_OP)) return { erro: "Escolha o cliente e o tipo." };
  const mensagem = dados.mensagem.trim().slice(0, 1000);
  if (!mensagem) return { erro: "Escreva a mensagem ou toque em Preencher com IA." };
  const { error } = await s.supabase.from("outreach_tasks").insert({ tenant_id: s.tenantId, contact_id: dados.contactId, motivo: dados.motivo, mensagem_enviada: mensagem, status: "pendente" });
  if (error) {
    console.error("[oportunidade] salvar", error.message);
    return { erro: "Não consegui salvar. Verifique se você tem permissão para criar." };
  }
  // "Quando chamar" vira tarefa no CRM, para aparecer no aviso do dia.
  const dia = new Date(`${hojeSP()}T12:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + (dados.quando === "amanha" ? 1 : dados.quando === "semana" ? 7 : 0));
  const { error: erroTarefa } = await s.supabase.from("crm_tarefas").insert({
    tenant_id: s.tenantId,
    contact_id: dados.contactId,
    criado_por: s.userId,
    tipo: "tarefa",
    titulo: `Chamar: ${MOTIVOS_OP[dados.motivo]}`,
    data: dia.toISOString().slice(0, 10),
    status: "pendente",
  });
  if (erroTarefa) console.error("[oportunidade] tarefa", erroTarefa.message);
  revalidatePath("/tarefas");
  return {};
}

export async function atualizarStatusTarefa(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) return;

  const supabase = await createClient();
  await supabase.from("outreach_tasks").update({ status }).eq("id", id);

  revalidatePath("/tarefas");
}

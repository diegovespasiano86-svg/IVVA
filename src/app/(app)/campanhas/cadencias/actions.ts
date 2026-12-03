"use server";

import { revalidatePath } from "next/cache";
import { sessaoDono } from "@/lib/dono";
import { escreverComIA, type RespostaIA } from "@/lib/ia-texto";
import { hojeSP } from "@/lib/crm-tarefas";

export type Passo = { dia: number; texto: string };

const ROTA = "/campanhas/cadencias";
const prefixo = (nome: string) => `Cadência ${nome.slice(0, 40)} ·`;

function limpar(passos: Passo[]): Passo[] {
  return (Array.isArray(passos) ? passos : [])
    .map((p) => ({ dia: Math.max(0, Math.min(365, Math.round(Number(p.dia) || 0))), texto: String(p.texto ?? "").trim().slice(0, 400) }))
    .filter((p) => p.texto)
    .sort((a, b) => a.dia - b.dia)
    .slice(0, 10);
}

export async function salvarCadencia(id: string | null, nome: string, passos: Passo[]): Promise<{ erro?: string }> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador mexe nas cadências." };
  const titulo = nome.trim().slice(0, 80);
  const lista = limpar(passos);
  if (!titulo || !lista.length) return { erro: "Dê um nome e escreva pelo menos um passo." };
  const { error } = id
    ? await s.supabase.from("cadencias").update({ nome: titulo, passos: lista }).eq("id", id)
    : await s.supabase.from("cadencias").insert({ nome: titulo, passos: lista });
  if (error) {
    console.error("[cadencias] salvar", error.message);
    return { erro: "Não consegui salvar agora." };
  }
  revalidatePath(ROTA);
  return {};
}

export async function apagarCadencia(id: string) {
  const s = await sessaoDono();
  if (!s || !id) return;
  await s.supabase.from("cadencias").delete().eq("id", id);
  revalidatePath(ROTA);
}

/** Coloca um cliente na sequência: cada passo vira uma tarefa no CRM, na data certa. Nada é enviado sozinho. */
export async function inscreverCliente(cadenciaId: string, contactId: string): Promise<{ erro?: string }> {
  const s = await sessaoDono();
  if (!s || !cadenciaId || !contactId) return { erro: "Escolha o cliente." };
  const [{ data: cad }, { data: contato }, { count }] = await Promise.all([
    s.supabase.from("cadencias").select("nome, passos").eq("id", cadenciaId).maybeSingle(),
    s.supabase.from("contacts").select("aceita_mensagem_automatica").eq("id", contactId).maybeSingle(),
    s.supabase.from("cadencia_inscritos").select("id", { count: "exact", head: true }).eq("cadencia_id", cadenciaId).eq("contact_id", contactId).eq("status", "ativa"),
  ]);
  if (!cad || !contato) return { erro: "Não encontrei a cadência ou o cliente." };
  if (contato.aceita_mensagem_automatica === false) return { erro: "Este cliente pediu para não receber mensagens." };
  if (count) return { erro: "Este cliente já está nesta cadência." };
  const inicio = hojeSP();
  const { error } = await s.supabase.from("cadencia_inscritos").insert({ cadencia_id: cadenciaId, contact_id: contactId, inicio });
  if (error) return { erro: "Não consegui incluir o cliente." };
  const tarefas = limpar(cad.passos as Passo[]).map((p, i) => ({
    tenant_id: s.tenantId,
    contact_id: contactId,
    criado_por: s.userId,
    tipo: "tarefa",
    titulo: `${prefixo(cad.nome)} passo ${i + 1}: ${p.texto}`.slice(0, 200),
    data: new Date(new Date(`${inicio}T12:00:00Z`).getTime() + p.dia * 86400000).toISOString().slice(0, 10),
    status: "pendente",
  }));
  const { error: erroTarefas } = await s.supabase.from("crm_tarefas").insert(tarefas);
  if (erroTarefas) {
    console.error("[cadencias] tarefas", erroTarefas.message);
    await s.supabase.from("cadencia_inscritos").delete().eq("cadencia_id", cadenciaId).eq("contact_id", contactId);
    return { erro: "Não consegui criar as tarefas." };
  }
  revalidatePath(ROTA);
  return {};
}

/** Cliente respondeu (ou saiu): para a sequência e remove as tarefas que faltavam. */
export async function pararInscricao(formData: FormData) {
  const s = await sessaoDono();
  const id = String(formData.get("id") ?? "");
  if (!s || !id) return;
  const status = formData.get("status") === "encerrada" ? "encerrada" : "respondeu";
  const { data: i } = await s.supabase.from("cadencia_inscritos").select("contact_id, cadencias(nome)").eq("id", id).maybeSingle();
  if (!i) return;
  await s.supabase.from("cadencia_inscritos").update({ status }).eq("id", id);
  const nome = (i.cadencias as unknown as { nome: string } | null)?.nome;
  if (nome) {
    const padrao = `${prefixo(nome).replace(/[\\%_]/g, "\\$&")}%`;
    await s.supabase.from("crm_tarefas").delete().eq("contact_id", i.contact_id).eq("status", "pendente").like("titulo", padrao);
  }
  revalidatePath(ROTA);
}

export async function gerarVariacoes(texto: string): Promise<RespostaIA> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador usa este recurso." };
  if (!texto.trim()) return { erro: "Escreva a mensagem primeiro." };
  return escreverComIA(
    s.supabase,
    "cadencia_variacoes",
    "Reescreva a mensagem de WhatsApp de 3 jeitos diferentes, curtos e naturais, em português do Brasil. Mantenha o sentido, {nome} quando existir e não invente preço, prazo ou desconto. Responda só com as 3 versões, uma por linha, sem numeração e sem markdown.",
    JSON.stringify({ negocio: s.negocio, mensagem: texto.slice(0, 600) }),
    400,
  );
}

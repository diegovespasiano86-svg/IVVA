"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ANIVERSARIO_OPCOES, FREQUENCIA_PADRAO_DIAS, IDIOMAS, SEGMENTOS_CAMPANHA, modeloPorId, normalizarNomeModelo, type AudienciaCampanha } from "@/lib/campanhas";
import { processarLotes } from "@/lib/campanhas-envio";
import { consultarModeloWhatsApp, criarModeloWhatsApp, type CategoriaModelo, type SituacaoModelo } from "@/lib/whatsapp";
import { pode } from "@/lib/permissoes";

// Toda ação aqui exige DONO. A regra é aplicada em duas camadas: aqui (mensagem amigável)
// e no banco (RLS + funções), que recusa qualquer outra coisa mesmo se esta camada falhar.

type Sb = Awaited<ReturnType<typeof createClient>>;

async function donoDaSessao(): Promise<{ supabase: Sb; tenantId: string } | { erro: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessão expirada. Entre de novo." };
  const { data: perfil } = await supabase.from("users").select("role, permissoes, tenant_id").eq("id", user.id).maybeSingle();
  if (!perfil?.tenant_id || !pode(perfil, "campanhas")) return { erro: "Só o dono do negócio pode gerenciar campanhas." };
  return { supabase, tenantId: perfil.tenant_id };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ehUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

function traduzir(msg: string | undefined): string {
  if (!msg) return "Não foi possível concluir. Tente de novo.";
  if (msg === "not allowed") return "Só o dono do negócio pode fazer isso.";
  return msg; // as funções do banco já devolvem mensagens em português
}

export type Retorno<T = object> = ({ erro: string } | ({ erro: null } & T));

export async function criarCampanha(formData: FormData) {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) redirect("/campanhas?e=permissao");

  const modelo = modeloPorId(String(formData.get("modelo") ?? ""));
  const nome = (modelo ? modelo.titulo : "Nova campanha").slice(0, 120);

  // Evita pilha de rascunhos iguais: se já existe um rascunho do mesmo modelo, ainda sem alterações, abre ele.
  let existente = ctx.supabase.from("campaigns").select("id").eq("status", "rascunho").eq("nome", nome);
  existente = modelo?.corpo ? existente.eq("mensagem_previa", modelo.corpo) : existente.is("mensagem_previa", null);
  const { data: igual } = await existente.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (igual) redirect(`/campanhas/${igual.id}`);

  const { data, error } = await ctx.supabase
    .from("campaigns")
    .insert({
      nome,
      template_nome: modelo?.nomeModelo ?? null,
      usa_nome: modelo ? true : false,
      mensagem_previa: modelo?.corpo ?? null,
      audiencia: modelo?.segmento ? { tipo: "segmento", segmento: modelo.segmento } : { tipo: "todos" },
    })
    .select("id")
    .single();
  if (error || !data) redirect("/campanhas?e=criar");
  revalidatePath("/campanhas");
  redirect(`/campanhas/${data.id}`);
}

export async function excluirRascunho(formData: FormData) {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) redirect("/campanhas?e=permissao");
  const id = String(formData.get("id") ?? "");
  if (!ehUuid(id)) redirect("/campanhas");
  await ctx.supabase.from("campaigns").delete().eq("id", id).eq("status", "rascunho");
  revalidatePath("/campanhas");
  redirect("/campanhas");
}

export type DadosRascunho = {
  id: string;
  nome: string;
  templateNome: string;
  idioma: string;
  usaNome: boolean;
  previa: string;
  audTipo: "todos" | "lista" | "etiqueta" | "segmento";
  audIds: string[];
  segmento: string;
  // ajustes do público (todos opcionais)
  dias?: number | null;
  aniv?: string;
  valorMin?: number | null;
  servico?: string;
  combinar?: "qualquer" | "todas";
  excluirListas?: string[];
  excluirEtiquetas?: string[];
  eListas?: string[];
  eEtiquetas?: string[];
  funil?: string[];
  freqDias?: number | null;
  agendadaPara: string | null; // ISO
};

export async function salvarRascunho(d: DadosRascunho): Promise<Retorno> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  if (!ehUuid(d.id)) return { erro: "Campanha inválida." };

  const nome = String(d.nome ?? "").trim().slice(0, 120);
  if (!nome) return { erro: "Dê um nome para a campanha." };

  const templateNome = normalizarNomeModelo(String(d.templateNome ?? ""));
  const idioma = IDIOMAS.some((i) => i.id === d.idioma) ? d.idioma : "pt_BR";
  const previa = String(d.previa ?? "").slice(0, 1024);

  const audiencia: AudienciaCampanha = { tipo: d.audTipo };
  if (d.audTipo === "segmento") {
    const seg = SEGMENTOS_CAMPANHA.find((x) => x.id === d.segmento);
    if (!seg) return { erro: "Escolha o perfil de clientes." };
    audiencia.segmento = seg.id;
    if (seg.ajuste === "dias") {
      const dias = Math.round(Number(d.dias ?? seg.dias));
      if (!Number.isFinite(dias) || dias < 1 || dias > 730) return { erro: "Os dias do perfil precisam estar entre 1 e 730." };
      audiencia.dias = dias;
    }
    if (seg.ajuste === "aniv") {
      audiencia.aniv = (ANIVERSARIO_OPCOES.find((o) => o.id === d.aniv)?.id ?? "mes") as AudienciaCampanha["aniv"];
    }
    if (seg.ajuste === "valor") {
      const v = Number(d.valorMin ?? 500);
      if (!Number.isFinite(v) || v < 0 || v > 9999999) return { erro: "Informe o valor mínimo gasto." };
      audiencia.valor_min = Math.round(v * 100) / 100;
    }
    if (seg.ajuste === "servico") {
      const sv = String(d.servico ?? "").trim().slice(0, 80);
      if (!sv) return { erro: "Digite o nome do serviço." };
      audiencia.servico = sv;
    }
  } else if (d.audTipo === "lista" || d.audTipo === "etiqueta") {
    const ids = (d.audIds ?? []).filter(ehUuid).slice(0, 50);
    if (ids.length === 0) return { erro: d.audTipo === "lista" ? "Escolha pelo menos uma lista." : "Escolha pelo menos uma etiqueta." };
    audiencia.ids = ids;
    if (ids.length > 1 && d.combinar === "todas") audiencia.combinar = "todas";
  } else if (d.audTipo !== "todos") return { erro: "Escolha o público." };

  const ids = (v?: string[]) => Array.from(new Set((v ?? []).filter(ehUuid))).slice(0, 50);
  if (ids(d.excluirListas).length) audiencia.excluir_listas = ids(d.excluirListas);
  if (ids(d.excluirEtiquetas).length) audiencia.excluir_etiquetas = ids(d.excluirEtiquetas);
  if (ids(d.eListas).length) audiencia.e_listas = ids(d.eListas);
  if (ids(d.eEtiquetas).length) audiencia.e_etiquetas = ids(d.eEtiquetas);
  const funil = Array.from(new Set((d.funil ?? []).map((f) => String(f).trim().slice(0, 40)).filter(Boolean))).slice(0, 12);
  if (funil.length) audiencia.funil = funil;
  const freq = Math.round(Number(d.freqDias ?? FREQUENCIA_PADRAO_DIAS));
  audiencia.freq_dias = Number.isFinite(freq) ? Math.min(Math.max(freq, 0), 90) : FREQUENCIA_PADRAO_DIAS;

  let agendada: string | null = null;
  if (d.agendadaPara) {
    const t = new Date(d.agendadaPara).getTime();
    if (!Number.isFinite(t)) return { erro: "Data de agendamento inválida." };
    if (t <= Date.now()) return { erro: "O agendamento precisa ser no futuro." };
    if (t > Date.now() + 60 * 86400000) return { erro: "Agende para até 60 dias à frente." };
    agendada = new Date(t).toISOString();
  }

  const { error } = await ctx.supabase
    .from("campaigns")
    .update({
      nome,
      template_nome: templateNome || null,
      template_idioma: idioma,
      usa_nome: !!d.usaNome,
      mensagem_previa: previa || null,
      audiencia,
      agendada_para: agendada,
    })
    .eq("id", d.id);
  if (error) return { erro: traduzir(error.message) };
  revalidatePath(`/campanhas/${d.id}`);
  return { erro: null };
}

export async function prepararCampanha(id: string): Promise<Retorno<{ resultado: Record<string, number | string> }>> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  if (!ehUuid(id)) return { erro: "Campanha inválida." };
  const { data, error } = await ctx.supabase.rpc("campanha_preparar", { p_campaign_id: id });
  if (error) return { erro: traduzir(error.message) };
  revalidatePath(`/campanhas/${id}`);
  return { erro: null, resultado: data as Record<string, number | string> };
}

export async function definirConsentimento(id: string, confirmado: boolean): Promise<Retorno> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  if (!ehUuid(id)) return { erro: "Campanha inválida." };
  // O banco troca a data enviada por agora() e grava quem confirmou: não dá para forjar.
  const { error } = await ctx.supabase.from("campaigns").update({ consentimento_confirmado_em: confirmado ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { erro: traduzir(error.message) };
  revalidatePath(`/campanhas/${id}`);
  return { erro: null };
}

async function chamarFuncao(nome: "campanha_iniciar" | "campanha_pausar" | "campanha_cancelar", id: string): Promise<Retorno<{ resultado: Record<string, unknown> }>> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  if (!ehUuid(id)) return { erro: "Campanha inválida." };
  const { data, error } = await ctx.supabase.rpc(nome, { p_campaign_id: id });
  if (error) return { erro: traduzir(error.message) };
  revalidatePath(`/campanhas/${id}`);
  revalidatePath("/campanhas");
  return { erro: null, resultado: data as Record<string, unknown> };
}

/**
 * Antes de iniciar, confere na Meta se o modelo está APROVADO. Se a consulta falhar (rede, token),
 * não trava o envio: o banco e o WhatsApp ainda barram o que não puder sair.
 */
export async function iniciarCampanha(id: string) {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  if (!ehUuid(id)) return { erro: "Campanha inválida." } as const;
  const { data: c } = await ctx.supabase.from("campaigns").select("template_nome, template_idioma, status").eq("id", id).maybeSingle();
  if (c?.status === "rascunho" && c.template_nome) {
    const conta = await contaWhatsApp(ctx.supabase);
    if (!("erro" in conta)) {
      try {
        const lista = await consultarModeloWhatsApp(conta.wabaId, conta.token, c.template_nome);
        const m = lista.find((x) => x.idioma === c.template_idioma) ?? lista[0];
        if (!m) return { erro: "A Meta não tem um modelo com este nome e idioma. Crie o modelo (ou confira o nome) antes de iniciar." } as const;
        if (m.status !== "APPROVED") {
          const situacao: Record<string, string> = { PENDING: "ainda está em análise na Meta", IN_APPEAL: "está em revisão na Meta", REJECTED: "foi recusado pela Meta", PAUSED: "está pausado pela Meta", DISABLED: "foi desativado pela Meta" };
          return { erro: `O modelo ${situacao[m.status] ?? "ainda não foi aprovado"}. Só dá para enviar depois de aprovado.` } as const;
        }
      } catch {
        // sem resposta da Meta: segue
      }
    }
  }
  return chamarFuncao("campanha_iniciar", id);
}
export const pausarCampanha = async (id: string) => chamarFuncao("campanha_pausar", id);
export const cancelarCampanha = async (id: string) => chamarFuncao("campanha_cancelar", id);

/**
 * Envia o próximo trecho da fila agora. O banco decide quem pode receber
 * (aceite, pausa de qualidade, teto de 250/dia). Devolve só contagens.
 */
export async function processarAgora(): Promise<Retorno<{ enviados: number; falhas: number; lotes: number }>> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  // Só processa as campanhas do PRÓPRIO negócio de quem clicou.
  const r = await processarLotes({ maxMs: 40000, limite: 25, tenantId: ctx.tenantId });
  revalidatePath("/campanhas");
  return { erro: null, ...r };
}


// ---------- Revisão de quem vai receber ----------

export type DestinatarioRevisao = { id: string; nome: string | null; telefone: string; status: string; erro: string | null };

export async function listarDestinatarios(id: string): Promise<Retorno<{ itens: DestinatarioRevisao[]; total: number }>> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  if (!ehUuid(id)) return { erro: "Campanha inválida." };
  const { data, error, count } = await ctx.supabase
    .from("campaign_recipients")
    .select("id, nome, telefone, status, erro", { count: "exact" })
    .eq("campaign_id", id)
    .order("nome", { ascending: true })
    .limit(500);
  if (error) return { erro: traduzir(error.message) };
  return { erro: null, itens: (data ?? []) as DestinatarioRevisao[], total: count ?? (data?.length ?? 0) };
}

export async function ajustarDestinatario(campanhaId: string, destinatarioId: string, remover: boolean): Promise<Retorno<{ total: number; ignorados: number }>> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return ctx;
  if (!ehUuid(campanhaId) || !ehUuid(destinatarioId)) return { erro: "Cliente inválido." };
  const { data, error } = await ctx.supabase.rpc("campanha_ajustar_destinatario", { p_campaign_id: campanhaId, p_recipient_id: destinatarioId, p_remover: remover });
  if (error) return { erro: traduzir(error.message) };
  const r = data as { total: number; ignorados: number };
  return { erro: null, total: r.total, ignorados: r.ignorados };
}

// ---------- Modelo de mensagem direto na Meta ----------
// O dono cria o modelo daqui, sem precisar abrir o Gerenciador do WhatsApp.

async function contaWhatsApp(supabase: Sb): Promise<{ wabaId: string; token: string } | { erro: string }> {
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!secret) return { erro: "Configuração do servidor incompleta. Fale com a gente." };
  const [{ data: resumo }, { data: contas }] = await Promise.all([
    supabase.rpc("whatsapp_resumo"),
    supabase.rpc("whatsapp_conta_atual_srv", { p_secret: secret }),
  ]);
  const conta = resumo as { status: string; business_account_id: string | null } | null;
  const token = (contas as { access_token?: string }[] | null)?.[0]?.access_token;
  if (!conta || conta.status !== "ativo" || !token) return { erro: "Conecte o WhatsApp em Canais antes de criar o modelo." };
  if (!conta.business_account_id) return { erro: "Não achei a conta do WhatsApp Business deste número. Reconecte em Canais." };
  return { wabaId: conta.business_account_id, token };
}

const IDS_IDIOMA = new Set(IDIOMAS.map((i) => i.id));

export async function criarModeloNaMeta(d: {
  nome: string;
  idioma: string;
  corpo: string;
  categoria: CategoriaModelo;
}): Promise<Retorno<{ status: string }>> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return { erro: ctx.erro };

  const nome = normalizarNomeModelo(d.nome);
  const corpo = d.corpo.trim();
  if (!nome) return { erro: "Dê um nome ao modelo (letras minúsculas, números e _)." };
  if (!IDS_IDIOMA.has(d.idioma)) return { erro: "Idioma inválido." };
  if (d.categoria !== "MARKETING" && d.categoria !== "UTILITY") return { erro: "Categoria inválida." };
  if (corpo.length < 10) return { erro: "Escreva o texto do modelo (pelo menos 10 letras)." };
  if (corpo.length > 1024) return { erro: "O texto do modelo passa de 1.024 letras." };
  // A ivva só preenche o primeiro nome: qualquer outra variável ficaria vazia no envio.
  if (/\{\{(?!1\}\})/.test(corpo)) return { erro: "Use só a variável {{1}} (o primeiro nome do cliente)." };
  if (/^\s*\{\{1\}\}/.test(corpo) || /\{\{1\}\}\s*$/.test(corpo)) return { erro: "A Meta não aceita o texto começando ou terminando com {{1}}." };

  const conta = await contaWhatsApp(ctx.supabase);
  if ("erro" in conta) return { erro: conta.erro };

  try {
    const r = await criarModeloWhatsApp(conta.wabaId, conta.token, { nome, idioma: d.idioma, categoria: d.categoria, corpo });
    return { erro: null, status: r.status };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "A Meta recusou a criação do modelo." };
  }
}

export async function situacaoModeloNaMeta(nomeBruto: string, idioma: string): Promise<Retorno<{ situacao: SituacaoModelo | null }>> {
  const ctx = await donoDaSessao();
  if ("erro" in ctx) return { erro: ctx.erro };
  const nome = normalizarNomeModelo(nomeBruto);
  if (!nome) return { erro: "Informe o nome do modelo." };
  const conta = await contaWhatsApp(ctx.supabase);
  if ("erro" in conta) return { erro: conta.erro };
  try {
    const lista = await consultarModeloWhatsApp(conta.wabaId, conta.token, nome);
    return { erro: null, situacao: lista.find((m) => m.idioma === idioma) ?? lista[0] ?? null };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Não consegui consultar a Meta." };
  }
}

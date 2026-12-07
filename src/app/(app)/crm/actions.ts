"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { contatoNoEscopo, type Escopo } from "@/lib/escopo-profissional";
import { definirAtendimentoRobo } from "../clientes/actions";
import { pode } from "@/lib/permissoes";
import { telefoneDeCadastro, variantesTelefone } from "@/lib/clientes";

async function contexto() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, permissoes, nome, professional_id")
    .eq("id", user.id)
    .maybeSingle();
  if (!perfil) return null;

  return { supabase, userId: user.id, ...perfil };
}

type Contexto = NonNullable<Awaited<ReturnType<typeof contexto>>>;

// Profissional só mexe nos contatos da própria base (os que cadastrou ou já atendeu).
async function podeMexerNoContato(ctx: Contexto, contactId: string): Promise<boolean> {
  if (pode(ctx, "equipe")) return true;
  const escopo: Escopo = {
    role: "profissional",
    tenantId: ctx.tenant_id,
    userId: ctx.userId,
    nome: ctx.nome,
    professionalId: ctx.professional_id ?? null,
  };
  return contatoNoEscopo(ctx.supabase, escopo, contactId);
}

export type ResultadoContato = { ok: boolean; erro?: string; contactId?: string; jaExistia?: string };

/** Cadastro único de "Novo contato" (Funil e Caixa de atendimento): entra na primeira fase do funil. */
export async function criarContato(formData: FormData): Promise<ResultadoContato> {
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 120);
  const digitado = String(formData.get("telefone") ?? "").trim();
  if (!nome || !digitado) return { ok: false, erro: "Preencha o nome e o WhatsApp." };
  const telefone = telefoneDeCadastro(digitado);
  if (!telefone) return { ok: false, erro: "Número inválido. Use DDD e número, ex.: (31) 99999-9999." };

  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  // Profissional cadastra contatos para a própria base; sem cadastro de profissional ligado, não dá.
  if (ctx.role === "profissional" && !ctx.professional_id) {
    return { ok: false, erro: "Seu acesso não está ligado a um profissional. Fale com o administrador." };
  }

  const { data: existentes } = await ctx.supabase
    .from("contacts")
    .select("id, nome")
    .eq("tenant_id", ctx.tenant_id)
    .in("telefone", [...variantesTelefone(telefone), digitado])
    .limit(1);
  const existente = existentes?.[0];
  if (existente) return { ok: true, contactId: existente.id, jaExistia: existente.nome };

  const { data: primeiraEtapa } = await ctx.supabase
    .from("funnel_stages")
    .select("key")
    .eq("tenant_id", ctx.tenant_id)
    .order("posicao", { ascending: true })
    .limit(1)
    .maybeSingle();

  const { data: criado, error } = await ctx.supabase
    .from("contacts")
    .insert({
      tenant_id: ctx.tenant_id,
      nome,
      telefone,
      status_funil: primeiraEtapa?.key ?? "sem_contato",
      professional_id: ctx.role === "profissional" ? ctx.professional_id : null,
    })
    .select("id")
    .single();
  if (error || !criado) return { ok: false, erro: "Não consegui salvar. Tente de novo." };

  revalidatePath("/crm");
  revalidatePath("/clientes");
  revalidatePath("/calendario");
  revalidatePath("/dashboard");
  return { ok: true, contactId: criado.id };
}

// Estrela dourada = atalho do "Só humano": enquanto o cliente tiver a estrela, o robô não responde e só
// a equipe atende (mesmo mecanismo do botão Só humano, robo_modo = observa). Tirar a estrela devolve ao robô.
// Também sobe o cliente para o topo da lista e da fase.
export async function alternarFavorito(contactId: string, favorito: boolean): Promise<{ ok: boolean }> {
  const ctx = await contexto();
  if (!ctx) return { ok: false };
  if (!(await podeMexerNoContato(ctx, contactId))) return { ok: false };

  if (favorito) {
    const r = await definirAtendimentoRobo(contactId, "observa", 0);
    if (!r.ok) return { ok: false };
    const { error } = await ctx.supabase.from("contacts").update({ favorito: true }).eq("id", contactId);
    if (error) return { ok: false };
  } else {
    // "atende" também apaga a estrela e devolve ao robô as conversas paradas só por causa do "só humano".
    const r = await definirAtendimentoRobo(contactId, "atende", 0);
    if (!r.ok) return { ok: false };
  }
  revalidatePath("/crm");
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${contactId}`);
  revalidatePath("/conversas");
  return { ok: true };
}

export async function confirmarVenda(contactId: string, ok: boolean) {
  const ctx = await contexto();
  if (!ctx) return;
  const { error } = await ctx.supabase.rpc("crm_confirmar_venda", { p_contact_id: contactId, p_ok: ok });
  if (error) console.error("[crm] confirmar venda", error.message);
  revalidatePath("/crm");
}

export async function moverContato(contactId: string, novoEstagio: string) {
  const ctx = await contexto();
  if (!ctx) return;
  if (!(await podeMexerNoContato(ctx, contactId))) return;

  const { data: contato } = await ctx.supabase
    .from("contacts")
    .select("status_funil")
    .eq("id", contactId)
    .maybeSingle();
  if (!contato || contato.status_funil === novoEstagio) return;

  const { data: estagios } = await ctx.supabase
    .from("funnel_stages")
    .select("key, label")
    .eq("tenant_id", ctx.tenant_id);
  const labelDe =
    estagios?.find((e) => e.key === contato.status_funil)?.label ??
    contato.status_funil;
  const labelPara =
    estagios?.find((e) => e.key === novoEstagio)?.label ?? novoEstagio;

  await ctx.supabase
    .from("contacts")
    .update({ status_funil: novoEstagio })
    .eq("id", contactId);

  await ctx.supabase.from("contact_notes").insert({
    tenant_id: ctx.tenant_id,
    contact_id: contactId,
    autor_id: ctx.userId,
    tipo: "mudanca_estagio",
    conteudo: `${ctx.nome} moveu de "${labelDe}" para "${labelPara}"`,
  });

  revalidatePath("/crm");
}

export async function buscarHistorico(contactId: string) {
  const ctx = await contexto();
  if (!ctx) return [];
  if (!(await podeMexerNoContato(ctx, contactId))) return [];

  const { data } = await ctx.supabase
    .from("contact_notes")
    .select("id, tipo, conteudo, created_at, users(nome)")
    .eq("contact_id", contactId)
    .order("created_at", { ascending: false });

  return (data ?? []).map((n) => ({
    id: n.id as string,
    tipo: n.tipo as string,
    conteudo: n.conteudo as string,
    created_at: n.created_at as string,
    autor: (n.users as unknown as { nome: string } | null)?.nome ?? null,
  }));
}

export async function adicionarNota(formData: FormData) {
  const contactId = String(formData.get("contact_id") ?? "");
  const conteudo = String(formData.get("conteudo") ?? "").trim();
  if (!contactId || !conteudo) return;

  const ctx = await contexto();
  if (!ctx) return;
  if (!(await podeMexerNoContato(ctx, contactId))) return;

  await ctx.supabase.from("contact_notes").insert({
    tenant_id: ctx.tenant_id,
    contact_id: contactId,
    autor_id: ctx.userId,
    tipo: "nota",
    conteudo,
  });

  revalidatePath("/crm");
}

const ESTADO_CIVIL_VALIDOS = [
  "solteiro",
  "casado",
  "uniao_estavel",
  "divorciado",
  "viuvo",
];

export async function atualizarContato(formData: FormData) {
  const contactId = String(formData.get("contact_id") ?? "");
  if (!contactId) return;

  const ctx = await contexto();
  if (!ctx) return;
  if (!(await podeMexerNoContato(ctx, contactId))) return;

  const nome = String(formData.get("nome") ?? "").trim();
  const empresa = String(formData.get("empresa") ?? "").trim();
  const telefone = String(formData.get("telefone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const dataNascimento = String(formData.get("data_nascimento") ?? "").trim();
  const estadoCivil = String(formData.get("estado_civil") ?? "").trim();
  const comoConheceu = String(formData.get("como_conheceu") ?? "").trim();

  await ctx.supabase
    .from("contacts")
    .update({
      nome: nome || undefined,
      ...(formData.has("empresa") ? { empresa: empresa || null } : {}),
      telefone: telefone || undefined,
      email: email || null,
      data_nascimento: dataNascimento || null,
      estado_civil: ESTADO_CIVIL_VALIDOS.includes(estadoCivil)
        ? estadoCivil
        : null,
      como_conheceu: comoConheceu || null,
    })
    .eq("id", contactId);

  revalidatePath("/crm");
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${contactId}`);
  revalidatePath("/conversas");
}

function slugify(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export async function criarEstagio(formData: FormData) {
  const label = String(formData.get("label") ?? "").trim();
  if (!label) return;

  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return;

  const { data: existentes } = await ctx.supabase
    .from("funnel_stages")
    .select("key, posicao")
    .eq("tenant_id", ctx.tenant_id)
    .order("posicao", { ascending: false })
    .limit(1);

  let key = slugify(label) || `estagio_${Date.now()}`;
  const { data: colisao } = await ctx.supabase
    .from("funnel_stages")
    .select("key")
    .eq("tenant_id", ctx.tenant_id)
    .eq("key", key)
    .maybeSingle();
  if (colisao) key = `${key}_${Date.now()}`;

  const proximaPosicao = (existentes?.[0]?.posicao ?? -1) + 1;

  await ctx.supabase.from("funnel_stages").insert({
    tenant_id: ctx.tenant_id,
    key,
    label,
    posicao: proximaPosicao,
  });

  revalidatePath("/crm");
}

export async function renomearEstagio(formData: FormData) {
  const stageId = String(formData.get("stage_id") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  if (!stageId || !label) return;

  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return;

  await ctx.supabase
    .from("funnel_stages")
    .update({ label })
    .eq("id", stageId)
    .eq("tenant_id", ctx.tenant_id);

  revalidatePath("/crm");
}

// Salva todas as fases de uma vez (nomes, ordem, novas e excluídas), a partir
// de um único botão "Salvar" no editor de fases.
export async function salvarFases(
  itens: { id: string | null; label: string }[],
  excluidos: string[],
): Promise<{ erro?: string }> {
  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return { erro: "Sem permissão." };

  const limpos = itens.map((i) => ({ id: i.id, label: String(i.label ?? "").trim() }));
  if (limpos.length === 0) return { erro: "Deixe ao menos uma fase." };
  if (limpos.some((i) => !i.label)) return { erro: "Há fase sem nome." };

  for (const id of excluidos) {
    const fd = new FormData();
    fd.set("stage_id", id);
    await excluirEstagio(fd);
  }

  const { data: atuais } = await ctx.supabase
    .from("funnel_stages")
    .select("id, key")
    .eq("tenant_id", ctx.tenant_id);
  const keys = new Set((atuais ?? []).map((e) => e.key));

  for (let pos = 0; pos < limpos.length; pos++) {
    const it = limpos[pos];
    if (it.id) {
      await ctx.supabase
        .from("funnel_stages")
        .update({ label: it.label, posicao: pos })
        .eq("id", it.id)
        .eq("tenant_id", ctx.tenant_id);
    } else {
      let key = slugify(it.label) || `estagio_${Date.now()}`;
      if (keys.has(key)) key = `${key}_${Date.now()}`;
      keys.add(key);
      await ctx.supabase.from("funnel_stages").insert({
        tenant_id: ctx.tenant_id,
        key,
        label: it.label,
        posicao: pos,
      });
    }
  }

  revalidatePath("/crm");
  return {};
}

export async function excluirEstagio(formData: FormData) {
  const stageId = String(formData.get("stage_id") ?? "");
  if (!stageId) return;

  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return;

  const { data: todos } = await ctx.supabase
    .from("funnel_stages")
    .select("id, key, posicao")
    .eq("tenant_id", ctx.tenant_id)
    .order("posicao", { ascending: true });
  if (!todos || todos.length <= 1) return; // sempre sobra ao menos 1 fase

  const alvo = todos.find((e) => e.id === stageId);
  if (!alvo) return;

  const destino = todos.find((e) => e.id !== stageId);
  if (!destino) return;

  // reatribui os contatos dessa fase para a primeira fase restante
  await ctx.supabase
    .from("contacts")
    .update({ status_funil: destino.key })
    .eq("tenant_id", ctx.tenant_id)
    .eq("status_funil", alvo.key);

  await ctx.supabase
    .from("funnel_stages")
    .delete()
    .eq("id", stageId)
    .eq("tenant_id", ctx.tenant_id);

  revalidatePath("/crm");
}

// Histórico de WhatsApp (Coexistência): a IA só sugere quem parece
// cliente — confirmar de verdade é sempre uma decisão manual do dono/
// equipe, nunca automática. Aqui o contato "oficial" nasce de fato.
export async function confirmarContatoHistorico(formData: FormData) {
  const historicoId = String(formData.get("historico_id") ?? "");
  if (!historicoId) return;

  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return;

  const { data: item } = await ctx.supabase
    .from("whatsapp_historico_contatos")
    .select("telefone, nome_sugerido")
    .eq("id", historicoId)
    .eq("tenant_id", ctx.tenant_id)
    .maybeSingle();
  if (!item) return;

  const { data: primeiraEtapa } = await ctx.supabase
    .from("funnel_stages")
    .select("key")
    .eq("tenant_id", ctx.tenant_id)
    .order("posicao", { ascending: true })
    .limit(1)
    .maybeSingle();

  const { data: contato } = await ctx.supabase
    .from("contacts")
    .insert({
      tenant_id: ctx.tenant_id,
      nome: item.nome_sugerido?.trim() || item.telefone,
      telefone: item.telefone,
      status_funil: primeiraEtapa?.key ?? "sem_contato",
      tipo_relacionamento: "cliente",
    })
    .select("id")
    .single();

  await ctx.supabase
    .from("whatsapp_historico_contatos")
    .update({ confirmado: true, contact_id: contato?.id ?? null })
    .eq("id", historicoId)
    .eq("tenant_id", ctx.tenant_id);

  revalidatePath("/crm");
}

// "Não é cliente" — só marca como revisado, sem criar contato. Some da
// lista de sugestões sem virar ninguém no funil.
export async function ignorarContatoHistorico(formData: FormData) {
  const historicoId = String(formData.get("historico_id") ?? "");
  if (!historicoId) return;

  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return;

  await ctx.supabase
    .from("whatsapp_historico_contatos")
    .update({ confirmado: true })
    .eq("id", historicoId)
    .eq("tenant_id", ctx.tenant_id);

  revalidatePath("/crm");
}

// Exclusão em cascata (direito de eliminação da LGPD) — apaga o contato,
// mensagens, agendamentos, notas, avaliações e o histórico de WhatsApp
// dele. Ação irreversível, por isso restrita ao dono e sempre com o
// tenant conferido dentro da própria função no banco (excluir_contato_lgpd).
export async function excluirContatoLgpd(formData: FormData) {
  const contactId = String(formData.get("contact_id") ?? "");
  if (!contactId) return { erro: "Contato inválido." };

  const ctx = await contexto();
  if (!ctx || ctx.role !== "dono") {
    return { erro: "Só o dono do negócio pode apagar um contato." };
  }

  const { error } = await ctx.supabase.rpc("excluir_contato_lgpd", {
    p_contact_id: contactId,
  });
  if (error) {
    return { erro: "Não consegui apagar o contato. Tenta de novo." };
  }

  revalidatePath("/crm");
  revalidatePath("/dashboard");
  revalidatePath("/calendario");
  revalidatePath("/conversas");
  return { erro: null };
}

export async function moverEstagioOrdem(formData: FormData) {
  const stageId = String(formData.get("stage_id") ?? "");
  const direcao = String(formData.get("direcao") ?? ""); // "up" | "down"
  if (!stageId || !["up", "down"].includes(direcao)) return;

  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return;

  const { data: todos } = await ctx.supabase
    .from("funnel_stages")
    .select("id, posicao")
    .eq("tenant_id", ctx.tenant_id)
    .order("posicao", { ascending: true });
  if (!todos) return;

  const idx = todos.findIndex((e) => e.id === stageId);
  const vizinhoIdx = direcao === "up" ? idx - 1 : idx + 1;
  if (idx === -1 || vizinhoIdx < 0 || vizinhoIdx >= todos.length) return;

  const atual = todos[idx];
  const vizinho = todos[vizinhoIdx];

  await ctx.supabase
    .from("funnel_stages")
    .update({ posicao: vizinho.posicao })
    .eq("id", atual.id);
  await ctx.supabase
    .from("funnel_stages")
    .update({ posicao: atual.posicao })
    .eq("id", vizinho.id);

  revalidatePath("/crm");
}

// ---------- Tarefas e lembretes ----------

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export type ResultadoTarefa = { erro?: string };

export async function listarTarefasContato(contactId: string) {
  const ctx = await contexto();
  if (!ctx) return [];
  if (!(await podeMexerNoContato(ctx, contactId))) return [];
  const { data } = await ctx.supabase
    .from("crm_tarefas")
    .select("id, contact_id, tipo, titulo, data, status")
    .eq("contact_id", contactId)
    .order("status", { ascending: false })
    .order("data", { ascending: true });
  return (data ?? []) as {
    id: string;
    contact_id: string;
    tipo: "tarefa" | "lembrete";
    titulo: string;
    data: string;
    status: "pendente" | "concluida";
  }[];
}

export async function criarTarefaCrm(formData: FormData): Promise<ResultadoTarefa> {
  const contactId = String(formData.get("contact_id") ?? "");
  const tipo = String(formData.get("tipo") ?? "");
  const titulo = String(formData.get("titulo") ?? "").trim().slice(0, 200);
  const data = String(formData.get("data") ?? "");
  if (tipo !== "tarefa" && tipo !== "lembrete") return { erro: "Escolha tarefa ou lembrete." };
  if (!titulo) return { erro: "Escreva o que precisa ser feito." };
  if (!DATA_ISO.test(data) || Number.isNaN(Date.parse(`${data}T12:00:00Z`))) return { erro: "Escolha a data." };

  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada. Entre de novo." };
  if (!(await podeMexerNoContato(ctx, contactId))) return { erro: "Esse cliente não está na sua base." };

  const { error } = await ctx.supabase.from("crm_tarefas").insert({
    tenant_id: ctx.tenant_id,
    contact_id: contactId,
    criado_por: ctx.userId,
    tipo,
    titulo,
    data,
  });
  if (error) return { erro: "Não foi possível salvar. Tente de novo." };
  revalidatePath("/crm");
  revalidatePath("/dashboard");
  return {};
}

export async function alternarTarefaCrm(id: string, concluida: boolean): Promise<ResultadoTarefa> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { erro: "Tarefa inválida." };
  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada." };
  // A RLS já garante que só o dono ou quem criou consegue alterar.
  const { error } = await ctx.supabase
    .from("crm_tarefas")
    .update({ status: concluida ? "concluida" : "pendente", concluida_em: concluida ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { erro: "Não foi possível atualizar." };
  revalidatePath("/crm");
  revalidatePath("/dashboard");
  return {};
}

export async function excluirTarefaCrm(id: string): Promise<ResultadoTarefa> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { erro: "Tarefa inválida." };
  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada." };
  const { error } = await ctx.supabase.from("crm_tarefas").delete().eq("id", id);
  if (error) return { erro: "Não foi possível apagar." };
  revalidatePath("/crm");
  revalidatePath("/dashboard");
  return {};
}

/** Nome do funil mostrado no título. Vazio volta ao nome padrão. Não muda as fases nem os clientes. */
export async function renomearFunil(nome: string): Promise<{ ok: boolean; erro?: string }> {
  const ctx = await contexto();
  if (!ctx || !pode(ctx, "clientes")) return { ok: false, erro: "Sem permissão." };
  const limpo = String(nome ?? "").trim().slice(0, 60);
  const { error } = await ctx.supabase.from("tenants").update({ funil_nome: limpo || null }).eq("id", ctx.tenant_id);
  if (error) return { ok: false, erro: "Não consegui salvar o nome agora." };
  revalidatePath("/crm");
  return { ok: true };
}

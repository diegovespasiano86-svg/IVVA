"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalizarDataNascimento, normalizarTelefone } from "@/lib/clientes";
import { pode } from "@/lib/permissoes";

type Sb = Awaited<ReturnType<typeof createClient>>;

async function contexto(): Promise<{ supabase: Sb; userId: string; tenantId: string; role: string; permissoes: unknown } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  if (!perfil) return null;
  return { supabase, userId: user.id, tenantId: perfil.tenant_id, role: perfil.role, permissoes: perfil.permissoes };
}

export async function adicionarNotaCliente(formData: FormData) {
  const contactId = String(formData.get("contact_id") ?? "");
  const conteudo = String(formData.get("conteudo") ?? "").trim().slice(0, 2000);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contactId) || !conteudo) return;
  const ctx = await contexto();
  if (!ctx) return;
  // A leitura passa pela RLS: se o contato não é do seu negócio, não aparece.
  const { data: contato } = await ctx.supabase.from("contacts").select("id").eq("id", contactId).maybeSingle();
  if (!contato) return;
  await ctx.supabase.from("contact_notes").insert({
    tenant_id: ctx.tenantId,
    contact_id: contactId,
    autor_id: ctx.userId,
    tipo: "nota",
    conteudo,
  });
  revalidatePath(`/clientes/${contactId}`);
}

export type LinhaImportacao = { nome: string; telefone: string; email?: string; instagram?: string; aniversario?: string; comoConheceu?: string; extras?: Record<string, string> };
export type ResultadoImportacao = {
  ok: boolean;
  erro?: string;
  inseridos: number;
  jaExistiam: number;
  invalidos: number;
  duplicadosNoArquivo: number;
};

const MAX_LINHAS = 2000;
const limpar = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/**
 * Importa clientes. Tudo é REVALIDADO aqui (o navegador não é confiável):
 * telefone normalizado, duplicados descartados (inclusive contra os já cadastrados
 * em qualquer formato) e consentimento só marcado se o dono declarar.
 */
export async function importarContatos(linhas: LinhaImportacao[], autorizado: boolean): Promise<ResultadoImportacao> {
  const vazio = { inseridos: 0, jaExistiam: 0, invalidos: 0, duplicadosNoArquivo: 0 };
  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: "Sessão expirada. Entre de novo.", ...vazio };
  if (!pode(ctx, "importar")) return { ok: false, erro: "Peça ao administrador a permissão de importar dados.", ...vazio };
  if (!Array.isArray(linhas) || linhas.length === 0) return { ok: false, erro: "Nenhuma linha para importar.", ...vazio };
  if (linhas.length > MAX_LINHAS) return { ok: false, erro: `Importe até ${MAX_LINHAS} clientes por vez.`, ...vazio };

  const { data: existentes } = await ctx.supabase.from("contacts").select("telefone").limit(20000);
  const jaTem = new Set((existentes ?? []).map((c) => normalizarTelefone(c.telefone) ?? c.telefone));

  const { data: etapa } = await ctx.supabase
    .from("funnel_stages")
    .select("key")
    .eq("tenant_id", ctx.tenantId)
    .order("posicao", { ascending: true })
    .limit(1)
    .maybeSingle();

  let invalidos = 0;
  let jaExistiam = 0;
  let duplicadosNoArquivo = 0;
  const vistos = new Set<string>();
  const novos: Record<string, unknown>[] = [];
  const extrasPorTel = new Map<string, string>();

  for (const l of linhas) {
    const tel = normalizarTelefone(limpar(l?.telefone, 40));
    const nome = limpar(l?.nome, 120);
    if (!tel || !nome) {
      invalidos++;
      continue;
    }
    if (vistos.has(tel)) {
      duplicadosNoArquivo++;
      continue;
    }
    vistos.add(tel);
    if (jaTem.has(tel)) {
      jaExistiam++;
      continue;
    }
    // Colunas extras da planilha (o dono pode trazer o que quiser): viram uma nota no cliente.
    const extras = Object.entries(l?.extras ?? {})
      .slice(0, 20)
      .map(([k, v]) => [limpar(k, 60), limpar(v, 300)])
      .filter(([k, v]) => k && v)
      .map(([k, v]) => `${k}: ${v}`);
    if (extras.length) extrasPorTel.set(tel, ["Informações da planilha importada", ...extras].join("\n").slice(0, 2000));
    const email = limpar(l?.email, 160);
    const instagram = limpar(l?.instagram, 80).replace(/^@/, "");
    novos.push({
      tenant_id: ctx.tenantId,
      nome,
      telefone: tel,
      email: /^\S+@\S+\.\S+$/.test(email) ? email : null,
      instagram: instagram || null,
      data_nascimento: normalizarDataNascimento(limpar(l?.aniversario, 20)),
      como_conheceu: limpar(l?.comoConheceu, 120) || null,
      status_funil: etapa?.key ?? "sem_contato",
      // Importado não tem consentimento comprovado: só liga se o dono declarar.
      aceita_mensagem_automatica: autorizado === true,
    });
  }

  let inseridos = 0;
  for (let i = 0; i < novos.length; i += 200) {
    const { data, error } = await ctx.supabase
      .from("contacts")
      .upsert(novos.slice(i, i + 200), { onConflict: "tenant_id,telefone", ignoreDuplicates: true })
      .select("id, telefone");
    if (error) return { ok: false, erro: "Houve um problema ao salvar parte dos clientes. Confira a lista e tente de novo.", inseridos, jaExistiam, invalidos, duplicadosNoArquivo };
    inseridos += data?.length ?? 0;
    const notas = (data ?? [])
      .filter((c) => extrasPorTel.has(c.telefone))
      .map((c) => ({ tenant_id: ctx.tenantId, contact_id: c.id, autor_id: ctx.userId, tipo: "nota", conteudo: extrasPorTel.get(c.telefone)! }));
    if (notas.length) await ctx.supabase.from("contact_notes").insert(notas);
  }

  // Trilha de auditoria (LGPD): quem importou, quantos e se declarou autorização para enviar mensagens.
  await ctx.supabase.rpc("evento_auditoria", {
    p_tipo: "importacao_clientes",
    p_detalhe: { user_id: ctx.userId, inseridos, ja_existiam: jaExistiam, invalidos, autorizado_envio: autorizado === true, em: new Date().toISOString() },
  });

  revalidatePath("/clientes");
  revalidatePath("/crm");
  revalidatePath("/dashboard");
  return { ok: true, inseridos, jaExistiam, invalidos, duplicadosNoArquivo };
}

export type ModoRobo = "atende" | "observa" | "ignora";

/**
 * Define como o robô trata um contato: atende (padrão), só humano (observa ou ignora)
 * ou silenciado por alguns dias. A leitura/escrita passa pela RLS: contato de outro
 * negócio não é encontrado.
 * dias: 0 = sem prazo (vale o modo); >0 = silencia o robô por esse tempo e volta sozinho.
 */
export async function definirAtendimentoRobo(contactId: string, modo: ModoRobo, dias: number): Promise<{ ok: boolean; erro?: string }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contactId)) return { ok: false, erro: "Contato inválido." };
  if (!["atende", "observa", "ignora"].includes(modo)) return { ok: false, erro: "Modo inválido." };
  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  const { data: contato } = await ctx.supabase.from("contacts").select("id").eq("id", contactId).maybeSingle();
  if (!contato) return { ok: false, erro: "Cliente não encontrado." };

  const prazo = Number.isFinite(dias) && dias > 0 ? Math.min(Math.floor(dias), 365) : 0;
  const ate = prazo > 0 ? new Date(Date.now() + prazo * 86400000).toISOString() : null;
  const { error } = await ctx.supabase
    .from("contacts")
    // A estrela dourada significa "sempre só humano": se o robô volta a atender (ou é só silenciado por
    // alguns dias), a estrela sai junto para as duas marcas nunca se contradizerem.
    .update({ robo_modo: modo, robo_silenciado_ate: ate, ...(modo === "atende" ? { favorito: false } : {}) })
    .eq("id", contactId);
  if (error) return { ok: false, erro: "Não consegui salvar. Tente de novo." };

  // Voltou a ser atendido pelo robô: devolve as conversas abertas que estavam
  // paradas só por causa dessa marca (não mexe nas que o robô passou pra humano por outro motivo).
  if (modo === "atende" && !ate) {
    await ctx.supabase
      .from("conversations")
      .update({ status: "bot", handoff_motivo: null, handoff_em: null })
      .eq("contact_id", contactId)
      .eq("status", "humano")
      .or("handoff_motivo.like.Silenciado até%,handoff_motivo.like.Atendimento só humano%");
  }

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${contactId}`);
  revalidatePath("/conversas");
  revalidatePath("/crm");
  return { ok: true };
}

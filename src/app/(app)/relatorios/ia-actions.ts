"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { carregarDataset } from "@/lib/relatorios-dados";
import { lerPeriodo } from "@/lib/relatorios";
import { executarSpec, normalizarSpec, type Resultado, type Spec } from "@/lib/relatorio-spec";
import { explicarRelatorio, pedirRelatorio } from "@/lib/relatorio-ia";

const MAX_FIXADOS = 5;
const MAX_SALVOS = 30;

async function contexto() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  if (!perfil || !pode(perfil, "relatorios", "ver")) return null;
  return { supabase, user, tenantId: perfil.tenant_id as string };
}

/** Roda um relatório (já validado) sobre os dados do negócio de quem está logado. */
export async function rodarRelatorio(specBruto: unknown): Promise<{ spec?: Spec; resultado?: Resultado; erro?: string }> {
  const c = await contexto();
  if (!c) return { erro: "Entre na sua conta para ver relatórios." };
  try {
    const spec = normalizarSpec(specBruto);
    const periodo = lerPeriodo(spec.periodo);
    const ds = await carregarDataset(c.supabase, spec.fonte, periodo);
    return { spec, resultado: executarSpec(spec, ds) };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Não consegui montar o relatório." };
  }
}

/** "Peça do seu jeito": a Ivva transforma o texto em pedido estruturado e o resultado sai dos dados do negócio. */
export async function gerarRelatorio(pedido: string): Promise<{ spec?: Spec; resultado?: Resultado; erro?: string }> {
  const c = await contexto();
  if (!c) return { erro: "Entre na sua conta para ver relatórios." };
  const texto = (pedido ?? "").trim();
  if (texto.length < 3) return { erro: "Escreva o que você quer ver. Exemplo: vendas por forma de pagamento." };
  const r = await pedirRelatorio(c.supabase, texto);
  if (!r.spec) return { erro: r.erro ?? "Não consegui montar esse relatório." };
  return rodarRelatorio(r.spec);
}

export async function explicarResultado(specBruto: unknown): Promise<{ texto?: string; erro?: string }> {
  const c = await contexto();
  if (!c) return { erro: "Entre na sua conta." };
  const r = await rodarRelatorio(specBruto);
  if (!r.spec || !r.resultado) return { erro: r.erro };
  return explicarRelatorio(c.supabase, r.spec, r.resultado);
}

export async function salvarRelatorio(specBruto: unknown): Promise<{ ok: boolean; id?: string; erro?: string }> {
  const c = await contexto();
  if (!c) return { ok: false, erro: "Entre na sua conta." };
  let spec: Spec;
  try {
    spec = normalizarSpec(specBruto);
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Relatório inválido." };
  }
  const { count } = await c.supabase.from("relatorios_salvos").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_SALVOS) return { ok: false, erro: `Você já tem ${MAX_SALVOS} relatórios salvos. Apague algum para salvar outro.` };
  const { data, error } = await c.supabase
    .from("relatorios_salvos")
    .insert({ tenant_id: c.tenantId, titulo: spec.titulo, spec, criado_por: c.user.id })
    .select("id")
    .single();
  if (error) {
    console.error("[relatorios] salvar", error.message);
    return { ok: false, erro: "Não consegui salvar agora. Tente de novo." };
  }
  revalidatePath("/relatorios");
  return { ok: true, id: data.id as string };
}

export async function renomearRelatorio(id: string, titulo: string): Promise<{ ok: boolean; erro?: string }> {
  const c = await contexto();
  if (!c) return { ok: false, erro: "Entre na sua conta." };
  const t = titulo.trim().slice(0, 80);
  if (!t) return { ok: false, erro: "Escreva um nome." };
  const { data: atual } = await c.supabase.from("relatorios_salvos").select("spec").eq("id", id).maybeSingle();
  if (!atual) return { ok: false, erro: "Relatório não encontrado." };
  const { error } = await c.supabase.from("relatorios_salvos").update({ titulo: t, spec: { ...(atual.spec as object), titulo: t } }).eq("id", id);
  if (error) return { ok: false, erro: "Não consegui renomear agora." };
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function apagarRelatorio(id: string): Promise<{ ok: boolean; erro?: string }> {
  const c = await contexto();
  if (!c) return { ok: false, erro: "Entre na sua conta." };
  const { error } = await c.supabase.from("relatorios_salvos").delete().eq("id", id);
  if (error) return { ok: false, erro: "Não consegui apagar agora." };
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function fixarRelatorio(id: string, fixar: boolean): Promise<{ ok: boolean; erro?: string }> {
  const c = await contexto();
  if (!c) return { ok: false, erro: "Entre na sua conta." };
  if (fixar) {
    const { count } = await c.supabase.from("relatorios_salvos").select("id", { count: "exact", head: true }).eq("painel", true);
    if ((count ?? 0) >= MAX_FIXADOS) return { ok: false, erro: `O Início mostra até ${MAX_FIXADOS} relatórios. Tire um para fixar este.` };
  }
  const { error } = await c.supabase.from("relatorios_salvos").update({ painel: fixar }).eq("id", id);
  if (error) return { ok: false, erro: "Não consegui atualizar agora." };
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
  return { ok: true };
}

/** Receber por e-mail todo dia, semana ou mês. `null` desliga. O envio sai no horário do envio diário do sistema. */
export async function agendarRelatorio(id: string, envio: "diario" | "semanal" | "mensal" | null): Promise<{ ok: boolean; erro?: string }> {
  const c = await contexto();
  if (!c) return { ok: false, erro: "Entre na sua conta." };
  if (envio !== null && !["diario", "semanal", "mensal"].includes(envio)) return { ok: false, erro: "Escolha todo dia, toda semana ou todo mês." };
  const email = c.user.email ?? null;
  if (envio && !email) return { ok: false, erro: "Sua conta não tem e-mail para receber o relatório." };
  const { error } = await c.supabase
    .from("relatorios_salvos")
    .update({ envio, envio_para: envio ? email : null, ultimo_envio: null })
    .eq("id", id);
  if (error) return { ok: false, erro: "Não consegui agendar agora." };
  revalidatePath("/relatorios");
  return { ok: true };
}

/** Desfazer de "apagar": recoloca o relatório como estava (nome, pedido, fixado e envio). */
export async function restaurarRelatorio(item: { titulo: string; spec: unknown; painel: boolean; envio: "diario" | "semanal" | "mensal" | null }): Promise<{ ok: boolean; erro?: string }> {
  const c = await contexto();
  if (!c) return { ok: false, erro: "Entre na sua conta." };
  let spec: Spec;
  try {
    spec = normalizarSpec(item.spec);
  } catch {
    return { ok: false, erro: "Não consegui desfazer." };
  }
  const { error } = await c.supabase.from("relatorios_salvos").insert({
    tenant_id: c.tenantId,
    titulo: String(item.titulo ?? spec.titulo).slice(0, 80),
    spec,
    painel: Boolean(item.painel),
    envio: item.envio,
    envio_para: item.envio ? c.user.email ?? null : null,
    criado_por: c.user.id,
  });
  if (error) return { ok: false, erro: "Não consegui desfazer." };
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { obterResumoUso } from "@/lib/uso-ia";
import { cobrarPacoteNoCartao, recargaPeloCartaoLigada } from "@/lib/recarga";
import type { Serie } from "@/lib/consumo";

/** Leitura leve para a tela se atualizar sozinha. */
export async function lerConsumo() {
  const supabase = await createClient();
  const [resumo, serie] = await Promise.all([obterResumoUso(supabase), supabase.rpc("consumo_serie")]);
  return { resumo, serie: serie.error ? null : (serie.data as Serie | null), lidoEm: new Date().toISOString() };
}

async function dono() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, role").eq("id", user.id).maybeSingle();
  if (perfil?.role !== "dono") return null;
  const { data: assinatura } = await supabase.from("subscriptions").select("stripe_customer_id").eq("tenant_id", perfil.tenant_id).maybeSingle();
  return { supabase, tenantId: perfil.tenant_id as string, customerId: (assinatura?.stripe_customer_id as string | null) ?? null };
}

export async function comprarNoCartao(): Promise<{ ok: boolean; texto: string }> {
  if (!recargaPeloCartaoLigada()) return { ok: false, texto: "A compra no cartão salvo ainda não está ligada." };
  const d = await dono();
  if (!d) return { ok: false, texto: "Só o dono do negócio pode comprar créditos." };
  if (!d.customerId) return { ok: false, texto: "Nenhum cartão cadastrado. Use o botão de pagamento." };
  const r = await cobrarPacoteNoCartao({ supabase: d.supabase, tenantId: d.tenantId, customerId: d.customerId, automatica: false });
  revalidatePath("/assinatura");
  return r;
}

export async function salvarRecarga(ativa: boolean, teto: number): Promise<{ ok: boolean; texto: string }> {
  if (!recargaPeloCartaoLigada()) return { ok: false, texto: "A recarga automática ainda não está ligada." };
  const d = await dono();
  if (!d) return { ok: false, texto: "Só o dono do negócio pode mudar a recarga." };
  const { error } = await d.supabase.rpc("recarga_salvar", { p_ativa: ativa, p_teto: teto });
  if (error) return { ok: false, texto: "Não foi possível salvar agora." };
  revalidatePath("/assinatura");
  return { ok: true, texto: ativa ? "Recarga automática ligada." : "Recarga automática desligada." };
}

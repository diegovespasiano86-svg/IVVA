import type { SupabaseClient } from "@supabase/supabase-js";

import type { TipoNegocio } from "@/lib/tipo-negocio-lista";

export { TIPOS_NEGOCIO, type TipoNegocio } from "@/lib/tipo-negocio-lista";

/** O que o negócio vende. Sem escolha salva, deduz pelo que já está no catálogo e na agenda. */
export async function carregarTipoNegocio(supabase: SupabaseClient): Promise<{ tipo: TipoNegocio; escolhido: boolean; temProdutos: boolean; temServicos: boolean }> {
  const [{ data: tenant }, { count: venda }, { count: servico }, { count: agenda }, { count: pedidos }] = await Promise.all([
    supabase.from("tenants").select("tipo_negocio").maybeSingle(),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("tipo", "venda"),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("tipo", "servico"),
    supabase.from("appointments").select("id", { count: "exact", head: true }),
    supabase.from("pedidos").select("id", { count: "exact", head: true }),
  ]);
  const salvo = (tenant as { tipo_negocio?: TipoNegocio | null } | null)?.tipo_negocio ?? null;
  const prod = (venda ?? 0) + (pedidos ?? 0) > 0;
  const serv = (servico ?? 0) + (agenda ?? 0) > 0;
  const tipo: TipoNegocio = salvo ?? (prod && serv ? "ambos" : prod ? "produtos" : serv ? "servicos" : "ambos");
  return { tipo, escolhido: !!salvo, temProdutos: tipo !== "servicos", temServicos: tipo !== "produtos" };
}

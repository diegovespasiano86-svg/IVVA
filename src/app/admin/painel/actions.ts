"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Marca a conta como cliente, interna, teste ou a conferir. O banco só aceita de administrador. */
export async function definirTipoConta(tenantId: string, tipo: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_definir_tipo", { p_tenant: tenantId, p_tipo: tipo });
  if (error) return { ok: false };
  revalidatePath("/admin/painel");
  return { ok: true };
}

/** Cache do robô por cliente: desligado, só no simulador ou ligado. O banco só aceita de administrador. */
export async function definirModoCache(tenantId: string, modo: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_definir_cache", { p_tenant: tenantId, p_modo: modo });
  if (error) return { ok: false };
  revalidatePath("/admin/painel");
  return { ok: true };
}

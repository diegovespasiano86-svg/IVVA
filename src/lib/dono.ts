import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Sessão do administrador do negócio (null para qualquer outra pessoa). */
export async function sessaoDono() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("role, tenant_id, tenants(nome)").eq("id", user.id).maybeSingle();
  if (perfil?.role !== "dono") return null;
  return { supabase, userId: user.id, tenantId: perfil.tenant_id as string, negocio: (perfil.tenants as unknown as { nome: string } | null)?.nome ?? "" };
}

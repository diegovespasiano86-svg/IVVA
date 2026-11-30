"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { AREAS, nivelDe, type Area, type Nivel } from "@/lib/permissoes";

/** Só o administrador define o que cada pessoa da equipe (ou convite pendente) pode fazer. */
export async function salvarPermissoes(alvo: "usuario" | "convite", id: string, valores: Record<Area, Nivel>): Promise<{ erro: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sua sessão expirou. Entre de novo." };
  const { data: perfil } = await supabase.from("users").select("tenant_id, role").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.role !== "dono") return { erro: "Só o administrador define os acessos." };

  const permissoes = Object.fromEntries(AREAS.map((a) => [a.id, nivelDe(valores, a.id)]));
  const { data, error } = await supabase
    .from(alvo === "convite" ? "invites" : "users")
    .update({ permissoes })
    .eq("id", id)
    .eq("tenant_id", perfil.tenant_id)
    .select("id");
  if (error || !data?.length) return { erro: "Não consegui salvar agora. Tente de novo." };
  revalidatePath("/equipe");
  return { erro: null };
}

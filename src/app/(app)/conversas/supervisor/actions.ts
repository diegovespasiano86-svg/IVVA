"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { lerRegrasEquipe } from "@/lib/supervisor";

export async function salvarRegrasEquipe(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const { data: perfil } = await supabase.from("users").select("role, tenant_id").eq("id", user.id).maybeSingle();
  if (perfil?.role !== "dono") return;
  const cfg = lerRegrasEquipe(Object.fromEntries(formData));
  const { error } = await supabase.from("bot_settings").update({ supervisor_config: cfg }).eq("tenant_id", perfil.tenant_id);
  if (error) console.error("[supervisor] salvar", error.message);
  revalidatePath("/conversas/supervisor");
}

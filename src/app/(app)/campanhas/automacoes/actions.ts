"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";

const CAMPOS = ["pos_venda_mensagem", "aniversario_mensagem", "indicacao_recompensa_texto"];

export async function salvarTextoAutomacao(formData: FormData) {
  const campo = String(formData.get("campo") ?? "");
  if (!CAMPOS.includes(campo)) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const { data: perfil } = await supabase.from("users").select("role, permissoes, tenant_id").eq("id", user.id).maybeSingle();
  if (!perfil || !pode(perfil, "robo", "editar")) return;
  const texto = String(formData.get("texto") ?? "").trim().slice(0, 600) || null;
  const { error } = await supabase.from("bot_settings").update({ [campo]: texto }).eq("tenant_id", perfil.tenant_id);
  if (error) console.error("[automacoes] texto", error.message);
  revalidatePath("/campanhas/automacoes");
}

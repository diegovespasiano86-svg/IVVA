"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { FATOR, type UnidadeRetorno } from "@/lib/regra-retorno";

export async function salvarRegras(_prev: string | undefined, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Sessão expirada, faça login de novo.";
  const { data: perfil } = await supabase.from("users").select("tenant_id, role").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.role !== "dono") return "Só o dono do negócio pode mudar as regras.";

  const fator = FATOR[String(formData.get("volta_unidade")) as UnidadeRetorno] ?? 1;
  const n = Math.round(Number(formData.get("volta_n")) || 30);
  const marcado = (campo: string) => formData.get(campo) === "on";

  const { error } = await supabase.from("bot_settings").upsert(
    {
      tenant_id: perfil.tenant_id,
      volta_modo: formData.get("volta_modo") === "tempo" ? "tempo" : "manual",
      volta_minutos: Math.min(43200, Math.max(1, n * fator)),
      coletar_nome: marcado("coletar_nome"),
      coletar_origem: marcado("coletar_origem"),
      pedir_email_primeiro_contato: marcado("pedir_email"),
      pedir_instagram_primeiro_contato: marcado("pedir_instagram"),
      usa_empresa: marcado("usa_empresa"),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id" },
  );
  if (error) return "Não consegui salvar. Tente de novo.";

  revalidatePath("/robo/regras");
  revalidatePath("/crm");
  return "ok";
}

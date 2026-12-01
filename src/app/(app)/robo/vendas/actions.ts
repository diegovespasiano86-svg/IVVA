"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { lerVendas, type QuemFecha } from "@/lib/vendas";

export async function salvarVendas(_prev: string | undefined, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Sessão expirada, faça login de novo.";
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  if (!perfil || !pode(perfil, "robo")) return "Só o dono do negócio pode mudar isso.";

  let bruto: unknown;
  try {
    bruto = JSON.parse(String(formData.get("config")));
  } catch {
    return "Não consegui ler as escolhas. Atualize a página.";
  }
  const cfg = lerVendas(bruto);
  const quem = String(formData.get("quem_fecha"));
  const quemFecha: QuemFecha = quem === "auto" || quem === "nao" ? quem : "ok";

  if ((cfg.pedidos || cfg.orcamento) && quemFecha !== "nao") {
    if (cfg.pedidos && !cfg.pagar_online && !cfg.pagar_pix_loja && !cfg.pagar_entrega) return "Marque pelo menos uma forma de o cliente pagar.";
    if (cfg.pedidos && !cfg.retirada && !cfg.entrega) return "Marque se o cliente retira, recebe em casa ou os dois.";
  }

  const { error } = await supabase.from("bot_settings").upsert(
    { tenant_id: perfil.tenant_id, vendas_config: cfg, venda_modo: quemFecha, updated_at: new Date().toISOString() },
    { onConflict: "tenant_id" },
  );
  if (error) return "Não consegui salvar. Tente de novo.";

  revalidatePath("/robo/vendas");
  revalidatePath("/robo/regras");
  revalidatePath("/pedidos");
  return "ok";
}

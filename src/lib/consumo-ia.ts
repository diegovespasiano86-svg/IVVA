// Grava quanto cada chamada à IA gastou, por negócio. É a base do custo por cliente no painel de admin.
import { createClient } from "@supabase/supabase-js";

export type UsoIA = {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
};

/** Negócio de quem está logado, para as telas que chamam a IA sem informar o cliente. */
async function negocioDaSessao(): Promise<string | null> {
  try {
    const { createClient: daSessao } = await import("@/lib/supabase/server");
    const supabase = await daSessao();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data } = await supabase.from("users").select("tenant_id").eq("id", user.id).maybeSingle();
    return data?.tenant_id ?? null;
  } catch {
    return null;
  }
}

/** `tenantId`: omitido = negócio da sessão; null = uso sem cliente (ex.: demonstração no site). */
export async function registrarConsumo(origem: string, modelo: string, uso: UsoIA | undefined, tenantId?: string | null) {
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!uso || !secret || !url || !anon) return;
  try {
    const negocio = tenantId === undefined ? await negocioDaSessao() : tenantId;
    const { error } = await createClient(url, anon).rpc("ia_registrar_consumo", {
      p_secret: secret,
      p_tenant_id: negocio,
      p_origem: origem,
      p_modelo: modelo,
      p_entrada: uso.input_tokens ?? 0,
      p_saida: uso.output_tokens ?? 0,
      p_cache_escrita: uso.cache_creation_input_tokens ?? 0,
      p_cache_leitura: uso.cache_read_input_tokens ?? 0,
    });
    if (error) console.error("[consumo-ia]", error.message);
  } catch (err) {
    // Medir nunca pode derrubar o atendimento.
    console.error("[consumo-ia]", err);
  }
}

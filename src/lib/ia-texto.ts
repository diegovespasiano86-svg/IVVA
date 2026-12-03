import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { registrarConsumo } from "@/lib/consumo-ia";
import { CONVERSAS_POR_PLANO, FOLGA_PERCENTUAL } from "@/lib/planos";

export type RespostaIA = { texto?: string; erro?: string };

/** Escreve um texto para a equipe usando o modelo econômico, descontando da franquia do negócio. */
export async function escreverComIA(supabase: SupabaseClient, origem: string, instrucao: string, pedido: string, maxTokens = 500): Promise<RespostaIA> {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) return { erro: "A IA não está configurada no momento." };

  const { data, error } = await supabase.rpc("ia_preenchimento_consumir", { p_limites: CONVERSAS_POR_PLANO, p_folga_pct: FOLGA_PERCENTUAL });
  if (error) {
    console.error("[ia-texto] contagem", error.message);
    return { erro: "Não consegui usar a IA agora. Tente de novo em instantes." };
  }
  if (!(data as { permitido?: boolean } | null)?.permitido) return { erro: "As conversas do seu plano acabaram. Veja Minha assinatura para comprar um pacote." };

  const modelo = process.env.ANTHROPIC_MODEL_BARATO ?? "claude-haiku-5-5";
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: modelo, max_tokens: maxTokens, system: instrucao, messages: [{ role: "user", content: pedido.slice(0, 12000) }] }),
    });
    const r = await res.json();
    if (!res.ok) {
      console.error("[ia-texto] API", r?.error);
      return { erro: "A IA não respondeu agora. Tente de novo." };
    }
    await registrarConsumo(origem, modelo, r.usage);
    const texto = ((r.content ?? []) as { type: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
    return texto ? { texto } : { erro: "A IA não escreveu nada. Tente de novo." };
  } catch (err) {
    console.error("[ia-texto]", err);
    return { erro: "A IA não respondeu agora. Tente de novo." };
  }
}

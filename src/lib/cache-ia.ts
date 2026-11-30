// Cache de instruções do robô, ligado por cliente no painel de admin.
// Desligado: o texto enviado à IA é exatamente o de sempre. Ligado: a parte que não muda vai primeiro e
// fica guardada por 5 minutos (cobrada a 10% quando reaproveitada); data, contato e conversa vão depois.
import { createClient } from "@supabase/supabase-js";

export type ModoCache = "desligado" | "simulador" | "ligado";

export type SistemaIA = string | { type: "text"; text: string; cache_control?: { type: "ephemeral" } }[];

export const usaCache = (modo: ModoCache, simulacao: boolean | undefined) => modo === "ligado" || (modo === "simulador" && Boolean(simulacao));

/** `variaveis`: os trechos de `partes` que mudam a cada conversa. `extras`: trechos fixos do negócio que vêm no fim. */
export function montarSistema(partes: string[], variaveis: Set<string>, extras: string[], comCache: boolean): SistemaIA {
  const cheias = (l: string[]) => l.filter(Boolean);
  if (!comCache) return cheias([...partes, ...extras]).join("\n\n");
  const fixo = cheias([...partes.filter((p) => !variaveis.has(p)), ...extras]).join("\n\n");
  const muda = cheias(partes.filter((p) => variaveis.has(p))).join("\n\n");
  return [
    { type: "text", text: fixo, cache_control: { type: "ephemeral" } },
    { type: "text", text: muda },
  ];
}

/** Escolha feita no painel. Qualquer falha na leitura mantém o robô como sempre foi. */
export async function lerModoCache(tenantId: string, secret: string, url: string, anonKey: string): Promise<ModoCache> {
  try {
    const { data } = await createClient(url, anonKey).rpc("ia_cache_modo", { p_secret: secret, p_tenant_id: tenantId });
    return data === "ligado" || data === "simulador" ? data : "desligado";
  } catch (err) {
    console.error("[cache-ia]", err);
    return "desligado";
  }
}

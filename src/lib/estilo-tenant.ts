import type { SupabaseClient } from "@supabase/supabase-js";
import { aplicarNome, lerEstilo, type Estilo } from "@/lib/estilo-robo";

/** O jeito que o dono escolheu em Personalidade, para as mensagens automáticas. Sem escolha, tudo continua como sempre foi. */
export async function estiloDoTenant(supabase: SupabaseClient, secret: string, tenantId: string, cache?: Map<string, Estilo>): Promise<Estilo> {
  const guardado = cache?.get(tenantId);
  if (guardado) return guardado;
  const { data } = await supabase.rpc("ia_estilo_tenant", { p_secret: secret, p_tenant_id: tenantId });
  const e = lerEstilo(data);
  cache?.set(tenantId, e);
  return e;
}

/** Como chamar o cliente nesta mensagem: "Maria", "Maria Souza" ou "" (sem usar o nome). */
export function nomeParaEnvio(nomeCompleto: string | null | undefined, tratamento: string | undefined): string {
  return aplicarNome("{nome}", nomeCompleto, tratamento ?? "primeiro_nome").trim();
}

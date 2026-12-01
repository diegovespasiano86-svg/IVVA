"use server";

import { createClient } from "@/lib/supabase/server";

export async function salvarPush(sub: { endpoint: string; p256dh: string; auth: string }): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("push_salvar", { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth });
  if (error) console.error("[push] não salvei o aparelho", error.message);
  return !error;
}

export async function removerPush(endpoint: string): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("push_remover", { p_endpoint: endpoint });
}

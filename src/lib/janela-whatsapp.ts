import type { SupabaseClient } from "@supabase/supabase-js";

export const AVISO_JANELA =
  "O WhatsApp só deixa escrever para quem mandou mensagem para o seu número nas últimas 24 h. Quando o cliente escrever, o campo de mensagem libera aqui.";

/** true quando o cliente escreveu há menos de 24 h (em qualquer conversa dele). */
export async function janelaAberta(supabase: SupabaseClient, contactId: string): Promise<boolean> {
  const { data } = await supabase
    .from("messages")
    .select("id, conversations!inner(contact_id)")
    .eq("conversations.contact_id", contactId)
    .eq("remetente", "contato")
    .gte("created_at", new Date(Date.now() - 86400000).toISOString())
    .limit(1);
  return Boolean(data?.length);
}

import { sendWhatsAppText } from "@/lib/whatsapp";
import type { createClient } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof createClient>>;

/** Manda um texto pelo WhatsApp do negócio. O telefone vem do banco (RLS), nunca do navegador. */
export async function enviarAoContato(supabase: Sb, telefone: string, texto: string): Promise<boolean> {
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!secret) return false;
  const { data: contas } = await supabase.rpc("whatsapp_conta_atual_srv", { p_secret: secret });
  const conta = contas?.[0];
  if (!conta) return false;
  try {
    await sendWhatsAppText({ phoneNumberId: conta.phone_number_id, token: conta.access_token }, telefone, texto);
    return true;
  } catch (err) {
    // Fora da janela de 24 h a Meta recusa texto livre: o horário continua valendo, só não avisamos.
    console.error("[agenda] aviso pelo WhatsApp não saiu", err instanceof Error ? err.message : err);
    return false;
  }
}

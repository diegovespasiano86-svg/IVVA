import type { SupabaseClient } from "@supabase/supabase-js";
import { podeEnviarAutomatico } from "@/lib/automacao";
import { estiloDoTenant, nomeParaEnvio } from "@/lib/estilo-tenant";
import type { Estilo } from "@/lib/estilo-robo";
import { textoResgate } from "@/lib/texto-resgate";
import { sendWhatsAppText } from "@/lib/whatsapp";

type Linha = {
  conversation_id: string;
  tenant_id: string;
  contact_nome: string | null;
  contact_telefone: string;
  proposta: string | null;
  texto_dono: string | null;
  toque: 1 | 2;
  phone_number_id: string;
  access_token: string;
};

/** Retoma quem sumiu, nas regras do dono. Sempre dentro das 24 h (sem modelo pago). */
export async function enviarResgates(supabase: SupabaseClient, secret: string) {
  const { data, error } = await supabase.rpc("robo_resgate_pendentes", { p_secret: secret });
  if (error) {
    console.error("[resgate] erro ao listar", error);
    return 0;
  }
  let enviados = 0;
  const estilos = new Map<string, Estilo>();
  const inicio = Date.now();
  for (const l of (data ?? []) as Linha[]) {
    if (Date.now() - inicio > 20_000) break;
    if (!(await podeEnviarAutomatico(supabase, secret, { tenantId: l.tenant_id, telefone: l.contact_telefone }))) continue;
    const texto = textoResgate(l.toque, nomeParaEnvio(l.contact_nome, (await estiloDoTenant(supabase, secret, l.tenant_id, estilos)).tratamento), l.proposta, l.texto_dono);
    // Marca antes de enviar: se algo falhar, não repete a cada 5 minutos.
    const { error: marca } = await supabase.rpc("robo_resgate_registrar", { p_secret: secret, p_conversation_id: l.conversation_id, p_toque: l.toque });
    if (marca) continue;
    try {
      await sendWhatsAppText({ phoneNumberId: l.phone_number_id, token: l.access_token }, l.contact_telefone, texto);
      await supabase.rpc("robo_resgate_registrar", { p_secret: secret, p_conversation_id: l.conversation_id, p_toque: l.toque, p_texto: texto });
      enviados++;
    } catch (err) {
      console.error("[resgate] falha ao enviar", l.conversation_id, err);
    }
  }
  return enviados;
}

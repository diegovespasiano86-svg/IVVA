// Pacote de conversas cobrado no cartão já salvo na Stripe (pelo clique do dono ou pela recarga automática).
// Fica desligado até RECARGA_CARTAO_ATIVA=1 na Vercel, depois de testado com a Stripe em modo de teste.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CONVERSAS_POR_PLANO, PACOTE_AVULSO } from "./planos";
import { cartaoSalvo, cancelarCobranca, confirmarCobranca, criarCobranca } from "./stripe-cartao";

export const recargaPeloCartaoLigada = () => process.env.RECARGA_CARTAO_ATIVA === "1";

export async function cobrarPacoteNoCartao(p: {
  supabase: SupabaseClient;
  tenantId: string;
  customerId: string;
  automatica: boolean;
}): Promise<{ ok: boolean; texto: string }> {
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!secret) return { ok: false, texto: "Não foi possível cobrar agora." };
  let cobrancaId: string | null = null;
  try {
    const cartao = await cartaoSalvo(p.customerId);
    if (!cartao) return { ok: false, texto: "Nenhum cartão salvo. Use o botão de pagamento." };

    // 1) cria sem cobrar, 2) registra a compra, 3) cobra: nunca há cobrança sem registro.
    cobrancaId = await criarCobranca({
      customerId: p.customerId,
      cartaoId: cartao.id,
      tenantId: p.tenantId,
      conversas: PACOTE_AVULSO.conversas,
      valorCentavos: PACOTE_AVULSO.valorCentavos,
      chave: `creditos-${p.tenantId}-${Math.floor(Date.now() / 60000)}`,
    });
    const { error } = await p.supabase.rpc("ia_creditos_registrar_compra", {
      p_secret: secret,
      p_tenant_id: p.tenantId,
      p_stripe_session_id: cobrancaId,
      p_conversas: PACOTE_AVULSO.conversas,
      p_valor_centavos: PACOTE_AVULSO.valorCentavos,
    });
    if (error) throw new Error(error.message);

    const status = await confirmarCobranca(cobrancaId, p.automatica);
    if (status !== "succeeded") {
      if (status !== "processing") await cancelarCobranca(cobrancaId);
      return { ok: false, texto: "O banco pediu confirmação ou recusou. Use o botão de pagamento." };
    }
    // Se esta confirmação falhar, a conferência de compras pendentes credita depois.
    await p.supabase.rpc("ia_creditos_confirmar", { p_secret: secret, p_stripe_session_id: cobrancaId });
    return { ok: true, texto: `Pagamento aprovado: +${PACOTE_AVULSO.conversas} conversas.` };
  } catch (err) {
    console.error("[recarga] falha ao cobrar no cartão", cobrancaId, err);
    // Recusada fica cancelada; se já tiver sido paga, a Stripe não cancela e a conferência de pendentes credita.
    if (cobrancaId) await cancelarCobranca(cobrancaId);
    return { ok: false, texto: "Não foi possível cobrar no cartão. Confira em Minha assinatura antes de tentar de novo." };
  }
}

/** Chamada pelo servidor quando as conversas e os créditos acabam. Devolve true se creditou. */
export async function tentarRecargaAutomatica(supabase: SupabaseClient, secret: string, tenantId: string): Promise<boolean> {
  if (!recargaPeloCartaoLigada()) return false;
  const { data, error } = await supabase.rpc("recarga_reservar", { p_secret: secret, p_tenant_id: tenantId, p_limites: CONVERSAS_POR_PLANO });
  const r = data as { ok?: boolean; customer?: string } | null;
  if (error || !r?.ok || !r.customer) return false;
  return (await cobrarPacoteNoCartao({ supabase, tenantId, customerId: r.customer, automatica: true })).ok;
}

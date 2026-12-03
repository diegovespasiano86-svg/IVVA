// Cobrança avulsa no cartão salvo (Stripe PaymentIntents), via fetch como em stripe.ts.
const API = "https://api.stripe.com/v1";

async function chamar<T>(caminho: string, corpo?: URLSearchParams, chaveUnica?: string): Promise<T> {
  const chave = process.env.STRIPE_SECRET_KEY;
  if (!chave) throw new Error("Stripe não configurado");
  const res = await fetch(`${API}${caminho}`, {
    method: corpo ? "POST" : "GET",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${chave}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(chaveUnica ? { "Idempotency-Key": chaveUnica } : {}),
    },
    body: corpo,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "Falha na Stripe");
  return data as T;
}

export type CartaoSalvo = { id: string; bandeira: string; final: string };

export async function cartaoSalvo(customerId: string): Promise<CartaoSalvo | null> {
  type Lista = { data?: { id: string; card?: { brand?: string; last4?: string } }[] };
  const r = await chamar<Lista>(`/payment_methods?customer=${encodeURIComponent(customerId)}&type=card&limit=1`);
  const c = r.data?.[0];
  return c ? { id: c.id, bandeira: c.card?.brand ?? "cartão", final: c.card?.last4 ?? "" } : null;
}

export async function criarCobranca(p: { customerId: string; cartaoId: string; tenantId: string; conversas: number; valorCentavos: number; chave: string }): Promise<string> {
  const corpo = new URLSearchParams({
    amount: String(p.valorCentavos),
    currency: "brl",
    customer: p.customerId,
    payment_method: p.cartaoId,
    "payment_method_types[0]": "card",
    description: `ivva · +${p.conversas} conversas com a IA`,
    "metadata[tipo]": "creditos_conversas",
    "metadata[tenant_id]": p.tenantId,
    "metadata[conversas]": String(p.conversas),
  });
  return (await chamar<{ id: string }>("/payment_intents", corpo, p.chave)).id;
}

export async function confirmarCobranca(id: string, semClienteNaTela: boolean): Promise<string> {
  const corpo = new URLSearchParams(semClienteNaTela ? { off_session: "true" } : {});
  return (await chamar<{ status: string }>(`/payment_intents/${id}/confirm`, corpo, `confirmar-${id}`)).status;
}

export async function cancelarCobranca(id: string): Promise<void> {
  await chamar(`/payment_intents/${id}/cancel`, new URLSearchParams()).catch(() => undefined);
}

export function lerCobranca(id: string) {
  return chamar<{ status: string; amount_received: number; metadata?: Record<string, string> }>(`/payment_intents/${id}`);
}

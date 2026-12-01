// Avisos automáticos ao cliente sobre o pedido (aprovado, pronto, recusado...). Texto fixo configurável pelo dono:
// não gasta IA e sai dentro da janela de 24h do WhatsApp, então não tem custo de modelo de mensagem.
import { createClient } from "@supabase/supabase-js";
import { sendWhatsAppText } from "@/lib/whatsapp";
import { brl, lerVendas, preencher, textoPrazo, type MensagensVendas } from "@/lib/vendas";

export type PedidoRow = {
  id: string;
  tenant_id: string;
  numero: number;
  tipo: "pedido" | "orcamento";
  valor: number;
  prazo_min: number | null;
  motivo_recusa: string | null;
  reembolso_pendente: boolean;
  entrega_tipo: "retirada" | "entrega" | null;
  pagamento: string;
  pagamento_status: string;
  status: string;
  cobranca_id: string | null;
};

type Envio = {
  pedido: PedidoRow;
  telefone: string | null;
  nome: string | null;
  phone_number_id: string | null;
  access_token: string | null;
  config: unknown;
};

function servidor() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!url || !anon || !secret) return null;
  return { supabase: createClient(url, anon), secret };
}

/** Manda ao cliente o aviso `quando`, preenchendo as chaves. Nunca derruba quem chamou: devolve se deu certo. */
export async function avisarCliente(
  pedidoId: string,
  quando: keyof MensagensVendas,
  extra: Record<string, string | number | null | undefined> = {},
): Promise<{ ok: boolean; motivo?: string }> {
  const s = servidor();
  if (!s) return { ok: false, motivo: "Configuração do servidor incompleta." };
  try {
    const { data } = await s.supabase.rpc("pedido_envio_dados", { p_secret: s.secret, p_pedido: pedidoId });
    const d = data as Envio | null;
    if (!d?.pedido) return { ok: false, motivo: "Pedido não encontrado." };
    if (!d.telefone || !d.phone_number_id || !d.access_token) return { ok: false, motivo: "WhatsApp do negócio ou do cliente indisponível." };

    const cfg = lerVendas(d.config);
    const p = d.pedido;
    const texto = preencher(cfg.msgs[quando], {
      nome: (d.nome ?? "").trim().split(/\s+/)[0] || "tudo bem",
      numero: p.numero,
      prazo: textoPrazo(p.prazo_min ?? cfg.tempo_preparo_min),
      valor: brl(Number(p.valor)),
      motivo: p.motivo_recusa ? `Motivo: ${p.motivo_recusa}. ` : "",
      reembolso: p.reembolso_pendente ? "O valor que você pagou será devolvido." : "",
      ...extra,
    });
    const r = await sendWhatsAppText({ phoneNumberId: d.phone_number_id, token: d.access_token }, d.telefone, texto);
    await s.supabase.rpc("pedido_registrar_aviso", { p_secret: s.secret, p_pedido: pedidoId, p_texto: texto, p_wa_id: r?.messages?.[0]?.id ?? null });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    console.error("[pedidos] falha ao avisar o cliente", pedidoId, quando, err);
    return { ok: false, motivo: /24 hours|window|janela/i.test(msg) ? "A conversa tem mais de 24 horas: chame o cliente pelo WhatsApp." : "Não consegui enviar pelo WhatsApp." };
  }
}

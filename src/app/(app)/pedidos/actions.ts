"use server";

import { revalidatePath } from "next/cache";
import { createClient as criarServidor } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { criarLinkPagamento, lerContaAsaas } from "@/lib/asaas";
import { avisarCliente, type PedidoRow } from "@/lib/pedidos-envio";
import { lerVendas } from "@/lib/vendas";

export type RespostaPedido = { ok: boolean; mensagem: string };

const ERROS: Record<string, string> = {
  ja_tratado: "Esse pedido já foi tratado por outra pessoa. A tela foi atualizada.",
  pedido_nao_encontrado: "Pedido não encontrado.",
  valor_invalido: "Digite um valor válido.",
  sem_acesso: "Sem acesso.",
};

/** Cria a cobrança no Asaas do negócio para um pedido já aprovado e devolve o link (ou null se não deu). */
async function cobrarPedido(tenantId: string, contatoId: string | null, conversaId: string | null, p: PedidoRow & { itens: { product_id: string | null; nome: string; qtd: number; preco_unit: number }[] }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!url || !anon || !secret) return null;
  try {
    const conta = await lerContaAsaas(tenantId);
    if (!conta) return null;
    const resumo = p.itens.map((i) => `${i.qtd}x ${i.nome}`).join(", ");
    const r = await criarLinkPagamento(conta, Number(p.valor), `Pedido ${p.numero}`, `Pedido #${p.numero} · ${resumo}`.slice(0, 120));
    const s = criarServidor(url, anon);
    const { data: cobId, error } = await s.rpc("cobranca_criar", {
      p_secret: secret,
      p_tenant: tenantId,
      p_contact: contatoId,
      p_professional: null,
      p_appointment: null,
      p_conversation: conversaId,
      p_itens: p.itens.map((i) => ({ product_id: i.product_id, nome: i.nome, qtd: i.qtd, preco_unit: i.preco_unit })),
      p_desconto: Math.max(0, Math.round((p.itens.reduce((t, i) => t + i.qtd * i.preco_unit, 0) - Number(p.valor)) * 100) / 100),
      p_valor: Number(p.valor),
      p_forma: "link",
      p_origem: "robo",
      p_asaas_id: r.id,
      p_url: r.url,
      p_pix: null,
    });
    if (error || !cobId) return null;
    await s.rpc("ia_pedido_cobranca", { p_secret: secret, p_pedido: p.id, p_cobranca: cobId });
    return r.url as string;
  } catch (err) {
    console.error("[pedidos] não consegui gerar o link do pedido", err);
    return null;
  }
}

export async function acaoPedido(id: string, acao: string, dado: Record<string, unknown> = {}): Promise<RespostaPedido> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, mensagem: "Sessão expirada, faça login de novo." };

  const { data: ped } = await supabase
    .from("pedidos")
    .select("id, tenant_id, numero, tipo, valor, prazo_min, motivo_recusa, reembolso_pendente, entrega_tipo, pagamento, pagamento_status, status, cobranca_id, contact_id, conversation_id, itens")
    .eq("id", id)
    .maybeSingle();
  if (!ped) return { ok: false, mensagem: ERROS.pedido_nao_encontrado };

  // Pedido com pagamento online ainda não pago e aprovado ANTES de cobrar: aprova e só então o link vai para o cliente.
  const cobrarDepois = acao === "aprovar" && ped.pagamento === "online" && ped.pagamento_status !== "pago" && !ped.cobranca_id;
  const { data: r, error } = await supabase.rpc("pedido_acao", {
    p_id: id,
    p_acao: acao,
    p_dado: { ...dado, aguardar_pagamento: cobrarDepois },
  });
  revalidatePath("/pedidos");
  if (error) {
    console.error("[pedidos] ação falhou", acao, error.message);
    return { ok: false, mensagem: "Não consegui concluir. Tente de novo." };
  }
  const res = r as { ok: boolean; erro?: string } | null;
  if (!res?.ok) return { ok: false, mensagem: ERROS[res?.erro ?? ""] ?? "Não consegui concluir." };

  // Avisos ao cliente.
  const aviso = async (quando: Parameters<typeof avisarCliente>[1], extra?: Record<string, string>) => {
    const e = await avisarCliente(id, quando, extra);
    return e.ok ? " Cliente avisado no WhatsApp." : ` Atenção: ${e.motivo ?? "não avisei o cliente"}`;
  };

  if (acao === "aprovar") {
    if (cobrarDepois) {
      const link = await cobrarPedido(ped.tenant_id, ped.contact_id, ped.conversation_id, ped as never);
      if (!link) return { ok: true, mensagem: "Aprovado, mas não consegui gerar o link de pagamento. Cobre o cliente pelo WhatsApp." };
      return { ok: true, mensagem: `Aprovado.${await aviso("link_pagamento", { link })}` };
    }
    return { ok: true, mensagem: `Aprovado e em preparo.${await aviso("aprovado")}` };
  }
  if (acao === "recusar") return { ok: true, mensagem: `Pedido recusado.${await aviso("recusado")}` };
  if (acao === "pronto") return { ok: true, mensagem: `Marcado.${await aviso(ped.entrega_tipo === "entrega" ? "saiu" : "pronto")}` };
  if (acao === "enviar_orcamento") {
    const detalhes = typeof dado.texto === "string" && dado.texto.trim() ? `${dado.texto.trim()}\n` : "";
    return { ok: true, mensagem: `Orçamento enviado.${await aviso("orcamento", { detalhes, valor: Number(dado.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) })}` };
  }
  if (acao === "cliente_aprovou") return { ok: true, mensagem: `Em andamento.${await aviso("em_andamento")}` };
  if (acao === "entregue") {
    const { data: bot } = await supabase.from("bot_settings").select("vendas_config").maybeSingle();
    const cfg = lerVendas(bot?.vendas_config);
    if (cfg.avaliacao_ativo && cfg.avaliacao_link) return { ok: true, mensagem: `Concluído.${await aviso("avaliacao", { link: cfg.avaliacao_link })}` };
    return { ok: true, mensagem: "Concluído." };
  }
  if (acao === "recebi") return { ok: true, mensagem: "Pagamento anotado e venda registrada." };
  return { ok: true, mensagem: "Pronto." };
}

/** Pausa os pedidos pelo robô (cozinha lotada, intervalo...). minutos = 0 volta a receber. */
export async function pausarPedidos(minutos: number): Promise<RespostaPedido> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, mensagem: "Sessão expirada, faça login de novo." };
  const m = Math.min(1440, Math.max(0, Math.round(Number(minutos) || 0)));
  const { error } = await supabase.rpc("vendas_pausar", { p_minutos: m });
  if (error) return { ok: false, mensagem: "Não consegui pausar agora. Tente de novo." };
  revalidatePath("/pedidos");
  return { ok: true, mensagem: m > 0 ? "Pedidos pausados." : "Voltou a receber pedidos." };
}

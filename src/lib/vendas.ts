// Como o negócio vende e atende pelo WhatsApp (tela Meu robô → Vendas e pedidos). Tudo é escolha do dono:
// o mesmo sistema serve clínica (só agenda), hamburgueria (pedidos), oficina (orçamentos) ou os três juntos.

export type QuemFecha = "auto" | "ok" | "nao"; // mesmo vocabulário de bot_settings.venda_modo

export type MensagensVendas = {
  recebido: string; // pagamento caiu, equipe ainda vai aprovar
  aprovado: string; // equipe aprovou
  link_pagamento: string; // aprovou e falta pagar (link)
  pronto: string;
  saiu: string;
  recusado: string;
  orcamento: string;
  em_andamento: string; // orçamento aprovado pelo cliente
};

export type VendasConfig = {
  modelo: string;
  pedidos: boolean; // vende produtos
  orcamento: boolean; // pede orçamento
  pagar_online: boolean; // recebe pelo Asaas dentro da ivva
  pagar_pix_loja: boolean; // Pix na chave da loja (a equipe confere)
  pagar_entrega: boolean; // paga na entrega / retirada
  aprovar_quando: "antes" | "depois"; // aprovar antes de cobrar ou depois de pago (só vale com pagamento online)
  retirada: boolean;
  entrega: boolean;
  entrega_taxa: number; // taxa fixa em reais (0 = sem taxa ou a combinar)
  entrega_info: string; // regiões, taxa por bairro, pedido mínimo...
  prazo_min: number; // em quantos minutos a equipe deve responder antes de o alerta ficar vermelho
  tempo_preparo_min: number; // prazo de preparo sugerido ao aprovar
  msgs: MensagensVendas;
};

export const MENSAGENS_PADRAO: MensagensVendas = {
  recebido: "Pedido #{numero} recebido, {nome}! ✅ Estamos confirmando com a equipe e já te aviso por aqui.",
  aprovado: "Pedido #{numero} confirmado, {nome}! 🙌 Já estamos preparando. Previsão: {prazo}.",
  link_pagamento: "Pedido #{numero} aprovado, {nome}! Para começarmos, é só pagar por este link (Pix ou cartão):\n{link}",
  pronto: "Seu pedido #{numero} está pronto! 🎉 Pode vir buscar.",
  saiu: "Seu pedido #{numero} saiu para entrega! 🛵 Já já chega aí.",
  recusado: "{nome}, sinto muito: não conseguimos atender o pedido #{numero}. {motivo}{reembolso}",
  orcamento: "{nome}, seu orçamento ficou em *{valor}*. {detalhes}Se estiver de acordo, é só me avisar por aqui que a gente já começa. 👍",
  em_andamento: "Combinado, {nome}! Já iniciamos o #{numero}. Qualquer novidade eu te aviso por aqui. 🙌",
};

export const VENDAS_PADRAO: VendasConfig = {
  modelo: "",
  pedidos: false,
  orcamento: false,
  pagar_online: false,
  pagar_pix_loja: false,
  pagar_entrega: false,
  aprovar_quando: "depois",
  retirada: true,
  entrega: false,
  entrega_taxa: 0,
  entrega_info: "",
  prazo_min: 5,
  tempo_preparo_min: 30,
  msgs: MENSAGENS_PADRAO,
};

/** Lê o que está salvo no banco, completando o que faltar com os padrões (nunca confia no formato salvo). */
export function lerVendas(bruto: unknown): VendasConfig {
  const b = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const bool = (k: keyof VendasConfig) => (typeof b[k] === "boolean" ? (b[k] as boolean) : (VENDAS_PADRAO[k] as boolean));
  const num = (k: keyof VendasConfig, min: number, max: number) => {
    const n = Number(b[k]);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : (VENDAS_PADRAO[k] as number);
  };
  const m = (b.msgs && typeof b.msgs === "object" ? b.msgs : {}) as Record<string, unknown>;
  const msgs = Object.fromEntries(
    (Object.keys(MENSAGENS_PADRAO) as (keyof MensagensVendas)[]).map((k) => [
      k,
      typeof m[k] === "string" && (m[k] as string).trim() ? (m[k] as string).slice(0, 600) : MENSAGENS_PADRAO[k],
    ]),
  ) as MensagensVendas;
  return {
    modelo: typeof b.modelo === "string" ? b.modelo.slice(0, 60) : "",
    pedidos: bool("pedidos"),
    orcamento: bool("orcamento"),
    pagar_online: bool("pagar_online"),
    pagar_pix_loja: bool("pagar_pix_loja"),
    pagar_entrega: bool("pagar_entrega"),
    aprovar_quando: b.aprovar_quando === "antes" ? "antes" : "depois",
    retirada: bool("retirada"),
    entrega: bool("entrega"),
    entrega_taxa: Math.round(num("entrega_taxa", 0, 1000) * 100) / 100,
    entrega_info: typeof b.entrega_info === "string" ? b.entrega_info.slice(0, 500) : "",
    prazo_min: Math.round(num("prazo_min", 1, 120)),
    tempo_preparo_min: Math.round(num("tempo_preparo_min", 5, 1440)),
    msgs,
  };
}

/** O negócio recebe pedidos ou orçamentos pelo robô? */
export const vendasLigadas = (c: VendasConfig | null | undefined) => Boolean(c && (c.pedidos || c.orcamento));

/** Substitui {chaves} do texto pelos valores do pedido. Chave sem valor some. */
export function preencher(texto: string, dados: Record<string, string | number | null | undefined>) {
  return texto
    .replace(/\{(\w+)\}/g, (_, k: string) => String(dados[k] ?? ""))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/ {2,}/g, " ")
    .trim();
}

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function textoPrazo(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Pontos de partida: só preenchem a tela, nada vale antes de salvar. */
export type ModeloVendas = { nome: string; sobre: string; quemFecha: QuemFecha; config: Partial<VendasConfig> };
export const MODELOS_VENDAS: ModeloVendas[] = [
  {
    nome: "Só agenda",
    sobre: "Dentista, clínica, consultório: o cliente só marca horário. Nada de pedidos.",
    quemFecha: "ok",
    config: { pedidos: false, orcamento: false },
  },
  {
    nome: "Hamburgueria e delivery",
    sobre: "Pedidos com entrega ou retirada. A equipe aprova antes de preparar.",
    quemFecha: "ok",
    config: { pedidos: true, orcamento: false, pagar_online: true, pagar_pix_loja: true, pagar_entrega: true, aprovar_quando: "depois", retirada: true, entrega: true, prazo_min: 5, tempo_preparo_min: 40 },
  },
  {
    nome: "Loja",
    sobre: "Venda de produtos com retirada ou envio. A equipe aprova cada pedido.",
    quemFecha: "ok",
    config: { pedidos: true, orcamento: false, pagar_online: true, pagar_pix_loja: true, pagar_entrega: false, aprovar_quando: "depois", retirada: true, entrega: true, prazo_min: 10, tempo_preparo_min: 60 },
  },
  {
    nome: "Oficina e serviços sob orçamento",
    sobre: "O cliente descreve o que precisa; a equipe manda o valor e ele aprova.",
    quemFecha: "ok",
    config: { pedidos: false, orcamento: true, pagar_online: false, pagar_pix_loja: false, pagar_entrega: true, prazo_min: 15 },
  },
  {
    nome: "Agenda e produtos juntos",
    sobre: "Estética, bem-estar: marca horário e também vende produtos (ex.: shakes).",
    quemFecha: "ok",
    config: { pedidos: true, orcamento: false, pagar_online: true, pagar_pix_loja: true, pagar_entrega: true, aprovar_quando: "depois", retirada: true, entrega: false, prazo_min: 5, tempo_preparo_min: 20 },
  },
];

export const ROTULO_STATUS: Record<string, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  novo: "Para aprovar",
  aguardando_cliente: "Aguardando o cliente",
  em_preparo: "Em preparo",
  pronto: "Pronto",
  entregue: "Concluído",
  recusado: "Recusado",
  cancelado: "Cancelado",
};

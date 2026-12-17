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
  confirmando: string; // a equipe ainda não aprovou (escalonamento)
  atraso: string; // o preparo passou do prazo
  avaliacao: string; // depois de concluir
};

export type DiaHorario = { de: string; ate: string } | null;
export type Area = { nome: string; taxa: number; prazo_min: number };
export type Origem = "instagram" | "google" | "site" | "anuncio" | "indicacao";
export const ORIGENS: [Origem, string][] = [
  ["instagram", "Instagram"],
  ["google", "Google"],
  ["site", "Site"],
  ["anuncio", "Anúncio pago"],
  ["indicacao", "Indicação"],
];
export type ServicoConfig = {
  link_calendario: boolean; // após agendar, o robô oferece o link para o cliente pôr na agenda dele
  aprovar_horario: "robo" | "equipe" | "preagenda"; // robô marca direto | equipe aprova na fila | só pré-agenda e chama a equipe
  cancel_horas: number; // 0 = sem regra; senão, prazo mínimo (em horas) para cancelar/remarcar
  cancel_perde_sinal: boolean;
  max_remarcacoes: number; // 0 = sem limite
  robo_remarca: boolean; // o robô pode remarcar/cancelar sozinho
  convenios: string; // texto livre: convênios aceitos
  orientacoes: string; // orientação geral enviada ao confirmar
  intervalo_min: number; // intervalo entre atendimentos (informativo para o robô)
};

export type VendasConfig = {
  servicos: boolean; // atende agenda de serviços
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
  // —— horário, pausa, prazos e limites ——
  horario_ativo: boolean; // restringe o horário de receber pedidos
  horario: Record<string, DiaHorario>; // 0=domingo ... 6=sábado
  fora_horario: "aceitar" | "informar"; // fora do horário: aceita para a abertura ou só informa
  pausa_ate: string | null; // pausa rápida
  capacidade_max: number; // 0 = sem limite de pedidos ao mesmo tempo
  capacidade_extra_min: number; // minutos a mais no prazo quando passa do limite
  encomenda_ativo: boolean;
  encomenda_horas: number;
  // —— entrega e valores ——
  taxa_modo: "fixa" | "bairro";
  areas: Area[];
  raio_km: number; // 0 = sem limite
  pedido_minimo: number;
  pedido_minimo_entrega: number;
  frete_gratis_acima: number;
  endereco_obrigatorio: boolean;
  // —— pagamento ——
  pagar_antes: "nunca" | "entrega" | "sempre"; // pagamento antecipado obrigatório
  entrega_formas: ("dinheiro" | "cartao" | "pix")[]; // na entrega ou retirada
  pergunta_troco: boolean;
  desconto_pix_pct: number;
  cupons: { codigo: string; pct: number }[];
  // —— equipe ——
  escalonar: boolean;
  escalonar_min: number;
  escalonar_avisa_cliente: boolean;
  atraso_aviso: boolean;
  atraso_tolerancia_min: number;
  cliente_cancela: boolean; // cliente pode cancelar até a equipe começar o preparo
  // —— depois do pedido ——
  avaliacao_ativo: boolean;
  avaliacao_link: string;
  recompra: boolean; // oferece repetir o último pedido
  // —— começo do atendimento ——
  origens: Partial<Record<Origem, { saudacao: string; oferta: string }>>;
  perguntas: string[]; // o que o robô descobre antes de seguir
  sugerir_produto: boolean; // modo misto: ao fechar serviço, sugere um produto
  servico: ServicoConfig;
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
  confirmando: "{nome}, seu pedido #{numero} está sendo confirmado pela equipe, só mais um instante! 🙏",
  atraso: "{nome}, o pedido #{numero} está levando um pouco mais que o previsto. Já está saindo, obrigado pela paciência! 🙏",
  avaliacao: "Obrigado pelo pedido, {nome}! 💜 Se puder, conta pra gente como foi: {link}",
};

const DIAS_PADRAO: Record<string, DiaHorario> = Object.fromEntries(
  [0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), d === 0 ? null : { de: "09:00", ate: "18:00" }]),
);
export const SERVICO_PADRAO: ServicoConfig = { aprovar_horario: "robo", cancel_horas: 0, cancel_perde_sinal: false, max_remarcacoes: 0, robo_remarca: true, link_calendario: false, convenios: "", orientacoes: "", intervalo_min: 0 };

export const VENDAS_PADRAO: VendasConfig = {
  servicos: true,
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
  horario_ativo: false,
  horario: DIAS_PADRAO,
  fora_horario: "aceitar",
  pausa_ate: null,
  capacidade_max: 0,
  capacidade_extra_min: 20,
  encomenda_ativo: false,
  encomenda_horas: 24,
  taxa_modo: "fixa",
  areas: [],
  raio_km: 0,
  pedido_minimo: 0,
  pedido_minimo_entrega: 0,
  frete_gratis_acima: 0,
  endereco_obrigatorio: true,
  pagar_antes: "nunca",
  entrega_formas: ["dinheiro", "cartao", "pix"],
  pergunta_troco: true,
  desconto_pix_pct: 0,
  cupons: [],
  escalonar: false,
  escalonar_min: 10,
  escalonar_avisa_cliente: true,
  atraso_aviso: false,
  atraso_tolerancia_min: 10,
  cliente_cancela: true,
  avaliacao_ativo: false,
  avaliacao_link: "",
  recompra: false,
  origens: {},
  perguntas: [],
  sugerir_produto: false,
  servico: SERVICO_PADRAO,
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
  const hh = (v: unknown, padrao: string) => (/^\d{2}:\d{2}$/.test(String(v)) ? String(v) : padrao);
  const horario: Record<string, DiaHorario> = {};
  const hb = (b.horario && typeof b.horario === "object" ? b.horario : {}) as Record<string, unknown>;
  for (let d = 0; d < 7; d++) {
    const x = hb[String(d)] as { de?: unknown; ate?: unknown } | null | undefined;
    horario[String(d)] = x && typeof x === "object" ? { de: hh(x.de, "09:00"), ate: hh(x.ate, "18:00") } : hb[String(d)] === undefined ? DIAS_PADRAO[String(d)] : null;
  }
  const areas = (Array.isArray(b.areas) ? b.areas : [])
    .map((a) => a as Record<string, unknown>)
    .filter((a) => typeof a?.nome === "string" && String(a.nome).trim())
    .slice(0, 60)
    .map((a) => ({ nome: String(a.nome).trim().slice(0, 60), taxa: Math.min(1000, Math.max(0, Number(a.taxa) || 0)), prazo_min: Math.min(600, Math.max(0, Math.round(Number(a.prazo_min) || 0))) }));
  const cupons = (Array.isArray(b.cupons) ? b.cupons : [])
    .map((c) => c as Record<string, unknown>)
    .filter((c) => typeof c?.codigo === "string" && String(c.codigo).trim())
    .slice(0, 30)
    .map((c) => ({ codigo: String(c.codigo).trim().slice(0, 30), pct: Math.min(100, Math.max(0, Number(c.pct) || 0)) }));
  const o = (b.origens && typeof b.origens === "object" ? b.origens : {}) as Record<string, { saudacao?: unknown; oferta?: unknown } | undefined>;
  const origens: VendasConfig["origens"] = {};
  for (const [k] of ORIGENS) {
    const x = o[k];
    if (x && (String(x.saudacao ?? "").trim() || String(x.oferta ?? "").trim())) origens[k] = { saudacao: String(x.saudacao ?? "").slice(0, 300), oferta: String(x.oferta ?? "").slice(0, 300) };
  }
  const sv = (b.servico && typeof b.servico === "object" ? b.servico : {}) as Record<string, unknown>;
  const sbool = (k: keyof ServicoConfig) => (typeof sv[k] === "boolean" ? (sv[k] as boolean) : (SERVICO_PADRAO[k] as boolean));
  const snum = (k: keyof ServicoConfig, max: number) => Math.min(max, Math.max(0, Math.round(Number(sv[k]) || 0)));
  const servico: ServicoConfig = {
    aprovar_horario: sv.aprovar_horario === "equipe" || sv.aprovar_horario === "preagenda" ? sv.aprovar_horario : "robo",
    cancel_horas: snum("cancel_horas", 720),
    cancel_perde_sinal: sbool("cancel_perde_sinal"),
    max_remarcacoes: snum("max_remarcacoes", 20),
    robo_remarca: sbool("robo_remarca"),
    link_calendario: sbool("link_calendario"),
    convenios: typeof sv.convenios === "string" ? sv.convenios.slice(0, 400) : "",
    orientacoes: typeof sv.orientacoes === "string" ? sv.orientacoes.slice(0, 600) : "",
    intervalo_min: snum("intervalo_min", 240),
  };
  const pausa = typeof b.pausa_ate === "string" && !Number.isNaN(Date.parse(b.pausa_ate)) ? b.pausa_ate : null;
  const formas = (Array.isArray(b.entrega_formas) ? b.entrega_formas : VENDAS_PADRAO.entrega_formas).filter((f): f is "dinheiro" | "cartao" | "pix" => f === "dinheiro" || f === "cartao" || f === "pix");
  return {
    servicos: typeof b.servicos === "boolean" ? b.servicos : true,
    horario_ativo: bool("horario_ativo"),
    horario,
    fora_horario: b.fora_horario === "informar" ? "informar" : "aceitar",
    pausa_ate: pausa,
    capacidade_max: Math.round(num("capacidade_max", 0, 500)),
    capacidade_extra_min: Math.round(num("capacidade_extra_min", 0, 240)),
    encomenda_ativo: bool("encomenda_ativo"),
    encomenda_horas: Math.round(num("encomenda_horas", 0, 720)),
    taxa_modo: b.taxa_modo === "bairro" ? "bairro" : "fixa",
    areas,
    raio_km: Math.round(num("raio_km", 0, 200)),
    pedido_minimo: Math.round(num("pedido_minimo", 0, 10000) * 100) / 100,
    pedido_minimo_entrega: Math.round(num("pedido_minimo_entrega", 0, 10000) * 100) / 100,
    frete_gratis_acima: Math.round(num("frete_gratis_acima", 0, 10000) * 100) / 100,
    endereco_obrigatorio: typeof b.endereco_obrigatorio === "boolean" ? b.endereco_obrigatorio : true,
    pagar_antes: b.pagar_antes === "entrega" || b.pagar_antes === "sempre" ? b.pagar_antes : "nunca",
    entrega_formas: formas.length ? formas : VENDAS_PADRAO.entrega_formas,
    pergunta_troco: typeof b.pergunta_troco === "boolean" ? b.pergunta_troco : true,
    desconto_pix_pct: Math.round(num("desconto_pix_pct", 0, 50) * 10) / 10,
    cupons,
    escalonar: bool("escalonar"),
    escalonar_min: Math.round(num("escalonar_min", 2, 240)),
    escalonar_avisa_cliente: typeof b.escalonar_avisa_cliente === "boolean" ? b.escalonar_avisa_cliente : true,
    atraso_aviso: bool("atraso_aviso"),
    atraso_tolerancia_min: Math.round(num("atraso_tolerancia_min", 0, 240)),
    cliente_cancela: typeof b.cliente_cancela === "boolean" ? b.cliente_cancela : true,
    avaliacao_ativo: bool("avaliacao_ativo"),
    avaliacao_link: typeof b.avaliacao_link === "string" ? b.avaliacao_link.trim().slice(0, 300) : "",
    recompra: bool("recompra"),
    origens,
    perguntas: (Array.isArray(b.perguntas) ? b.perguntas : []).filter((p): p is string => typeof p === "string" && p.trim().length > 0).slice(0, 8).map((p) => p.trim().slice(0, 120)),
    sugerir_produto: bool("sugerir_produto"),
    servico,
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
/** `tipos`: em quais tipos de negócio (escolhidos na implantação) o modelo aparece primeiro. */
/** `exemplos`: os negócios que costumam usar o modelo, mostrados em letra pequena embaixo do nome. */
export type ModeloVendas = { nome: string; exemplos: string; sobre: string; tipos: ("servicos" | "produtos" | "ambos")[]; quemFecha: QuemFecha; config: Partial<VendasConfig> };
export const MODELOS_VENDAS: ModeloVendas[] = [
  {
    nome: "Só agenda",
    exemplos: "Salão, barbearia, clínica, consultório, estúdio, personal",
    sobre: "O cliente só marca horário pelo WhatsApp. Nada de pedidos.",
    tipos: ["servicos", "ambos"],
    quemFecha: "ok",
    config: { servicos: true, pedidos: false, orcamento: false },
  },
  {
    nome: "Delivery de comida",
    exemplos: "Lanchonete, pizzaria, marmitaria, doceria, açaí",
    sobre: "Pedido com entrega ou retirada. A equipe aprova antes de preparar.",
    tipos: ["produtos", "ambos"],
    quemFecha: "ok",
    config: { servicos: false, pedidos: true, orcamento: false, pagar_online: true, pagar_pix_loja: true, pagar_entrega: true, aprovar_quando: "depois", retirada: true, entrega: true, prazo_min: 5, tempo_preparo_min: 40, capacidade_max: 12, capacidade_extra_min: 20, escalonar: true, escalonar_min: 10, atraso_aviso: true, pergunta_troco: true, recompra: true },
  },
  {
    nome: "Loja com retirada ou envio",
    exemplos: "Roupas, cosméticos, presentes, suplementos, artigos em geral",
    sobre: "O cliente compra pelo WhatsApp e a equipe aprova cada pedido.",
    tipos: ["produtos", "ambos"],
    quemFecha: "ok",
    config: { servicos: false, pedidos: true, orcamento: false, pagar_online: true, pagar_pix_loja: true, pagar_entrega: false, aprovar_quando: "depois", retirada: true, entrega: true, prazo_min: 10, tempo_preparo_min: 60, encomenda_ativo: true, encomenda_horas: 24 },
  },
  {
    nome: "Serviço sob orçamento",
    exemplos: "Oficina, reforma, assistência técnica, eventos, fotografia",
    sobre: "O cliente conta o que precisa, a equipe manda o valor e ele aprova.",
    tipos: ["servicos", "ambos"],
    quemFecha: "ok",
    config: { servicos: true, pedidos: false, orcamento: true, pagar_online: false, pagar_pix_loja: false, pagar_entrega: true, prazo_min: 15 },
  },
  {
    nome: "Agenda e produtos juntos",
    exemplos: "Estética, bem-estar, pet shop, salão que vende produtos",
    sobre: "Marca horário e também vende produtos (ex.: shakes, cosméticos, ração).",
    tipos: ["ambos"],
    quemFecha: "ok",
    config: { servicos: true, pedidos: true, orcamento: false, pagar_online: true, pagar_pix_loja: true, pagar_entrega: true, aprovar_quando: "depois", retirada: true, entrega: false, prazo_min: 5, tempo_preparo_min: 20, sugerir_produto: true },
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

export const NOMES_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Data e hora de Brasília, sem depender do fuso do servidor. */
export function agoraBrasilia(d = new Date()) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { dia, minutos: Number(get("hour")) * 60 + Number(get("minute")) };
}
const emMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

export type SituacaoLoja = { aberta: boolean; pausada: boolean; proxima: string | null };

/** A loja recebe pedidos agora? Considera pausa rápida e horários por dia da semana. */
export function situacaoLoja(c: VendasConfig, d = new Date()): SituacaoLoja {
  if (c.pausa_ate && Date.parse(c.pausa_ate) > d.getTime()) return { aberta: false, pausada: true, proxima: null };
  if (!c.horario_ativo) return { aberta: true, pausada: false, proxima: null };
  const { dia, minutos } = agoraBrasilia(d);
  const hoje = c.horario[String(dia)];
  if (hoje && minutos >= emMin(hoje.de) && minutos < emMin(hoje.ate)) return { aberta: true, pausada: false, proxima: null };
  if (hoje && minutos < emMin(hoje.de)) return { aberta: false, pausada: false, proxima: `hoje às ${hoje.de}` };
  for (let i = 1; i <= 7; i++) {
    const n = (dia + i) % 7;
    const h = c.horario[String(n)];
    if (h) return { aberta: false, pausada: false, proxima: `${i === 1 ? "amanhã" : NOMES_DIA[n]} às ${h.de}` };
  }
  return { aberta: false, pausada: false, proxima: null };
}

/** Taxa e prazo para o bairro que o cliente informou (por bairro) ou a taxa fixa. */
export function taxaParaBairro(c: VendasConfig, bairro: string | null | undefined): { ok: boolean; taxa: number; prazo_min: number | null } {
  if (c.taxa_modo !== "bairro") return { ok: true, taxa: c.entrega_taxa, prazo_min: null };
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const alvo = norm(bairro ?? "");
  const a = alvo ? c.areas.find((x) => norm(x.nome) === alvo) ?? c.areas.find((x) => alvo.includes(norm(x.nome)) || norm(x.nome).includes(alvo)) : undefined;
  return a ? { ok: true, taxa: a.taxa, prazo_min: a.prazo_min || null } : { ok: false, taxa: 0, prazo_min: null };
}

// Fonte única de verdade de "o que cada plano inclui" — usado tanto pra
// gating de UI (dashboard, páginas) quanto pra qualquer lógica de negócio
// que precise saber se um tenant tem direito a um recurso.
export type PlanoId = "essencial" | "profissional" | "completo";

export const PLANOS_ORDEM: PlanoId[] = ["essencial", "profissional", "completo"];

export const PLANO_LABEL: Record<PlanoId, string> = {
  essencial: "Essencial",
  profissional: "Profissional",
  completo: "Completo",
};

export type Recurso =
  | "calendarios_multiplos"
  | "comissao_automatica"
  | "sac_avaliacoes"
  | "reengajamento_automatico"
  | "fila_espera"
  | "cancelamento_pelo_chat"
  | "estoque"
  | "resposta_por_audio"
  | "admin_pelo_whatsapp"
  | "sinal_antecipado"
  | "recibo_automatico"
  | "estudio_diagnostico";

// Plano mínimo em que cada recurso passa a existir.
const RECURSO_PLANO_MINIMO: Record<Recurso, PlanoId> = {
  calendarios_multiplos: "profissional",
  comissao_automatica: "profissional",
  // SAC é de todos os planos (decisão do Vespa, 03/12): cliente esperando atendimento não fica atrás de plano.
  sac_avaliacoes: "essencial",
  reengajamento_automatico: "profissional",
  fila_espera: "profissional",
  cancelamento_pelo_chat: "profissional",
  estoque: "profissional",
  resposta_por_audio: "profissional",
  admin_pelo_whatsapp: "completo",
  sinal_antecipado: "completo",
  recibo_automatico: "completo",
  estudio_diagnostico: "profissional",
};

// ---- Limite mensal de conversas atendidas pela IA ------------------------
// Fonte única dos números: o app envia esta tabela ao banco, que escolhe pelo
// plano do cliente (ver supabase-migrations/2026-10-05_limite_conversas_ia.sql).
// Mudou aqui? Mude também src/lib/site.ts do site (ivva-site) e o texto de /planos.
//
// "Conversa" = todas as respostas da IA para o mesmo cliente do negócio dentro de
// 24 horas. O mês é o mês-calendário (renova dia 1º) e soma o mês inteiro.
export const CONVERSAS_POR_PLANO: Record<PlanoId, number> = {
  essencial: 300,
  profissional: 700,
  completo: 1500,
};

// Respostas médias por conversa, só para mostrar a equivalência ("≈ 1.800 respostas").
export const RESPOSTAS_POR_CONVERSA_MEDIA = 6;

// Teto de respostas dentro de uma mesma conversa (24h): barra laços e abuso.
// Passou disso, a conversa vai para a equipe do negócio.
export const RESPOSTAS_POR_CONVERSA_MAX = 30;

// Depois que as conversas do plano e os créditos avulsos acabam, a IA ainda
// atende esta folga (% do limite do plano) para o atendimento não parar de uma vez.
// Zere para bloquear exatamente no limite.
export const FOLGA_PERCENTUAL = 20;

// Pacote de crédito avulso: não expira e é usado depois das conversas do plano.
export const PACOTE_AVULSO = { conversas: 100, valorCentavos: 5900 } as const;

export function limiteConversas(plano: string | null | undefined): number {
  return CONVERSAS_POR_PLANO[normalizarPlano(plano)];
}

export function formatarNumero(n: number): string {
  return n.toLocaleString("pt-BR");
}

function normalizarPlano(plano: string | null | undefined): PlanoId {
  return PLANOS_ORDEM.includes(plano as PlanoId) ? (plano as PlanoId) : "essencial";
}

export function temRecurso(plano: string | null | undefined, recurso: Recurso): boolean {
  const atual = PLANOS_ORDEM.indexOf(normalizarPlano(plano));
  const minimo = PLANOS_ORDEM.indexOf(RECURSO_PLANO_MINIMO[recurso]);
  return atual >= minimo;
}

export function planoMinimoPara(recurso: Recurso): PlanoId {
  return RECURSO_PLANO_MINIMO[recurso];
}

export function nomePlano(plano: string | null | undefined): string {
  return PLANO_LABEL[normalizarPlano(plano)];
}

/** Regra de cancelamento (mesmo texto do site: ivva-site src/content/faq.ts e /termos). */
export const POLITICA_CANCELAMENTO =
  "Cancele quando quiser, sem multa. Não há reembolso proporcional (pro-rata): o acesso fica ativo até o fim do período contratado. No plano anual, você pode congelar a assinatura e voltar quando quiser, sem reembolso. Fica preservado o direito de arrependimento de 7 dias previsto em lei.";

/** Mensalidade de tabela de cada plano, em reais. Usada só para estimar o retorno nos relatórios. */
export const PRECO_MENSAL: Record<PlanoId, number> = { essencial: 297, profissional: 447, completo: 597 };

export function precoMensal(plano: string | null | undefined): number {
  return PRECO_MENSAL[(plano ?? "essencial") as PlanoId] ?? PRECO_MENSAL.essencial;
}

// Janela da Black Friday 2026 (13/11 a 30/11). Hoje só serve para o desconto do anual, que está desligado.
export const BLACK_FRIDAY = { inicio: Date.parse("2026-11-13T00:00:00-03:00"), fim: Date.parse("2026-12-01T00:00:00-03:00") };
/** Desconto de 40% no plano anual da Black Friday. Desligado em 24/11/2026; religar numa campanha de 2027. */
export const DESCONTO_ANUAL_BF_ATIVO = false;
export function emBlackFriday(agora = Date.now()): boolean {
  return agora >= BLACK_FRIDAY.inicio && agora < BLACK_FRIDAY.fim;
}
// IVVA BLACK prorrogada: 60 dias grátis no cartão para quem assina de 13/11 até 31/12/2026 (só paga em 2027).
// Vale só para o teste grátis. O desconto de 40% no anual está desligado (DESCONTO_ANUAL_BF_ATIVO).
export const BLACK_60 = { inicio: BLACK_FRIDAY.inicio, fim: Date.parse("2027-01-01T00:00:00-03:00"), dias: 60 } as const;
export function emBlack60(agora = Date.now()): boolean {
  return agora >= BLACK_60.inicio && agora < BLACK_60.fim;
}
export function diasDeTeste(agora = Date.now()): number {
  return emBlack60(agora) ? BLACK_60.dias : 14;
}

// Convite IVVA BLACK (lista /60-dias do site): link app.ivva.app.br/planos?convite=black60, mandado depois do bate-papo.
// Só vale para quem está na lista (conferido no servidor pelo e-mail ou WhatsApp). 60 dias grátis contados do dia em que assina.
export const CONVITE_60 = { codigo: "black60", dias: 60 } as const;
/** Fim do teste do convite (segundos Unix): 60 dias a partir de agora, no fim do dia (horário de Brasília). */
export function fimDoConvite60(agora = Date.now()): number {
  const dia = new Date(agora + CONVITE_60.dias * 24 * 60 * 60 * 1000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return Math.floor(Date.parse(`${dia}T23:59:00-03:00`) / 1000);
}

// Regras de leitura do painel gerencial: custo, saúde de uso e prioridades de contato.
import { limiteConversas, precoMensal } from "@/lib/planos";

export type Consumo = { d?: string; o: string; m: string; n: number; e: number; s: number; ce: number; cl: number };
export type Dia = { d: string; c: number; r: number; h: number };
export type Tipo = "cliente" | "interna" | "teste" | "conferir";

export type Empresa = {
  id: string; nome: string; plano: string; segmento: string | null; criado_em: string; tipo: Tipo;
  assinatura: string | null; teste_fim: string | null; dono: string | null; email: string | null; telefone: string | null; ultimo_acesso: string | null;
  usuarios: number; profissionais: number; whatsapp: boolean; robo_pausado: boolean; horarios: boolean;
  base: number; regras: number; produtos: number; midias: number; campanhas: number; contatos: number; conversas: number;
  pediu_humano: number; assumido_celular: number; testes: number; conversas_mes: number; limite_mes: number | null;
  agendamentos: number; agendamentos_ia: number; vendas: Record<string, { n: number; v: number }>;
  cobrancas: number; cobrancas_pagas: number; asaas: boolean; mercadopago: boolean; pix_chave: boolean; google: boolean;
  chamados: number; diagnostico: string | null; dias: Dia[]; consumo: Consumo[];
};

export type Lead = {
  nome: string; email: string; telefone: string | null; segmento: string | null; criado_em: string;
  convite_em: string | null; campanha: string; tenant_id: string | null; admin: boolean;
};

export type Parado = { nome: string | null; email: string; telefone: string | null; nome_negocio: string | null; plano: string | null; status: string; updated_at: string };

export type Painel = {
  gerado_em: string; banco_bytes: number; consumo_desde: string | null;
  empresas: Empresa[]; consumo_sem_cliente: Consumo[]; leads: Lead[]; cadastros_parados: Parado[];
};

/** Teto de custo aprovado: 25% da mensalidade. */
export const TETO = 0.25;
/** Dólar usado na conversão. O custo é estimativa: a cobrança real é a fatura da Anthropic. */
export const DOLAR = 5.5;
// US$ por milhão de tokens. Cache: leitura 10% e escrita 125% do preço de entrada.
const PRECO_MODELO = (m: string) => (m.includes("haiku") ? { e: 0.1, s: 0.5 } : m.includes("opus") ? { e: 5, s: 25 } : { e: 2, s: 10 });

export function custoReais(c: Consumo): number {
  const p = PRECO_MODELO(c.m);
  return ((c.e * p.e + c.s * p.s + c.ce * p.e * 1.25 + c.cl * p.e * 0.1) / 1e6) * DOLAR;
}
export const somaCusto = (l: Consumo[]) => l.reduce((t, c) => t + custoReais(c), 0);

export const ORIGEM: Record<string, string> = {
  atendimento: "Atendimento no WhatsApp", simulador: "Testes no simulador", assistente_dono: "Assistente do dono",
  ajuda: "Pergunte à Ivva", organizar: "Colar e organizar", ler_conteudo: "Leitura de arquivos e sites", sugestao: "Sugestão para a base",
  resumo_conversa: "Resumo de conversas", historico_whatsapp: "Histórico do WhatsApp", observador: "Observador de conversas",
  diagnostico: "Diagnóstico", demo_site: "Demonstração do site",
};

export const preco = (e: Empresa) => precoMensal(e.plano);
export const teto = (e: Empresa) => preco(e) * TETO;
export const limite = (e: Empresa) => e.limite_mes ?? limiteConversas(e.plano);
export const pagando = (e: Empresa) => e.assinatura === "ativa";

export const diasDesde = (iso: string | null, agora: string) => (iso ? Math.floor((Date.parse(agora) - Date.parse(iso)) / 86400000) : null);

/** Soma das mensagens num intervalo, contando dias para trás a partir de hoje (0 = hoje). */
export function msgsEntre(e: Empresa, agora: string, de: number, ate: number) {
  const dia = (n: number) => new Date(Date.parse(agora) - n * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const ini = dia(ate), fim = dia(de);
  return e.dias.filter((x) => x.d >= ini && x.d <= fim).reduce((t, x) => ({ c: t.c + x.c, r: t.r + x.r, h: t.h + x.h }), { c: 0, r: 0, h: 0 });
}

/** Comparação semanal só com dias fechados: de ontem para trás, contra os 7 dias antes. Hoje ainda não terminou. */
export const semanas = (e: Empresa, agora: string) => ({ atual: msgsEntre(e, agora, 1, 7), antes: msgsEntre(e, agora, 8, 14) });

export function parteDoRobo(l: { r: number; h: number }[]): number | null {
  const r = l.reduce((t, x) => t + x.r, 0), h = l.reduce((t, x) => t + x.h, 0);
  return r + h ? Math.round((r / (r + h)) * 100) : null;
}

/** Oito sinais de que o cliente está tirando proveito do sistema. Cada um vale o mesmo. */
export const SINAIS: [string, (e: Empresa, agora: string) => boolean][] = [
  ["WhatsApp", (e) => e.whatsapp],
  ["Horários", (e) => e.horarios],
  ["Base", (e) => e.base >= 10],
  ["Testou", (e) => e.testes > 0],
  ["Robô atende", (e) => e.dias.some((d) => d.r > 0)],
  ["Agenda", (e) => e.agendamentos > 0],
  ["Recebe online", (e) => e.asaas || e.mercadopago || e.cobrancas > 0],
  ["Acessou na semana", (e, a) => (diasDesde(e.ultimo_acesso, a) ?? 99) < 7],
];
export const saude = (e: Empresa, agora: string) => Math.round((SINAIS.filter((s) => s[1](e, agora)).length / SINAIS.length) * 100);

export type Acao = { titulo: string; porque: string; peso: number; tipo: "ajuda" | "upsell" | "risco" };

/** O que fazer por esta empresa, do mais urgente ao menos urgente. */
export function acoes(e: Empresa, agora: string): Acao[] {
  const l: Acao[] = [];
  const add = (peso: number, tipo: Acao["tipo"], titulo: string, porque: string) => l.push({ peso, tipo, titulo, porque });
  const { atual, antes } = semanas(e, agora), mes = msgsEntre(e, agora, 0, 29);
  const custo = somaCusto(e.consumo), uso = e.conversas_mes / Math.max(1, limite(e));
  const sem = diasDesde(e.ultimo_acesso, agora);
  if (antes.r >= 10 && atual.r < antes.r * 0.5) add(95, "risco", "Robô respondendo menos", `${atual.r} respostas nos últimos 7 dias completos contra ${antes.r} nos 7 anteriores`);
  if (custo > teto(e)) add(92, "risco", "Custo acima do teto", `R$ ${custo.toFixed(2)} no mês para um teto de R$ ${teto(e).toFixed(0)}`);
  if (e.chamados > 0) add(90, "ajuda", "Responder chamado", `${e.chamados} chamado(s) em aberto`);
  if (!e.testes && !e.whatsapp) add(85, "ajuda", "Fazer o primeiro teste junto", "Nunca usou o simulador");
  if (!e.whatsapp) add(80, "ajuda", "Conectar o WhatsApp", "Sem o número o robô não atende ninguém");
  if (e.whatsapp && e.robo_pausado) add(78, "risco", "Robô pausado", "O WhatsApp está ligado, mas o robô está desligado");
  if (e.whatsapp && mes.h > mes.r * 2 && mes.h > 20) add(70, "ajuda", "Equipe atende mais que o robô", `30 dias: equipe ${mes.h} mensagens, robô ${mes.r}`);
  if (sem !== null && sem >= 5) add(65, "risco", "Sem acessar o sistema", `Último acesso há ${sem} dias`);
  if (!e.horarios) add(60, "ajuda", "Cadastrar horários por dia", "O robô precisa deles para marcar certo");
  if (e.diagnostico === "falhou") add(55, "ajuda", "Gerar o diagnóstico de novo", "A última geração falhou");
  if (e.regras > 60) add(50, "ajuda", "Enxugar as regras", `${e.regras} regras encarecem cada resposta e podem confundir o robô`);
  if (uso >= 0.8) add(88, "upsell", "Oferecer plano maior ou pacote", `Já usou ${Math.round(uso * 100)}% das conversas do mês`);
  if (e.plano === "essencial" && e.profissionais >= 2) add(45, "upsell", "Oferecer o Profissional", `${e.profissionais} profissionais no plano Essencial`);
  if (e.whatsapp && !e.asaas && !e.mercadopago) add(40, "ajuda", "Ligar o recebimento online", "Nenhuma conta Asaas ou Mercado Pago");
  const fim = e.teste_fim ? Math.ceil((Date.parse(e.teste_fim) - Date.parse(agora)) / 86400000) : null;
  if (!pagando(e) && fim !== null && fim <= 15) add(93, "risco", "Teste acabando", fim >= 0 ? `Faltam ${fim} dias` : "O teste já terminou");
  return l.sort((a, b) => b.peso - a.peso);
}

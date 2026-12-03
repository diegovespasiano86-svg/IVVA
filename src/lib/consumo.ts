// Contas da tela "Plano e consumo": previsão de quando as conversas acabam e quando compensa subir de plano.
import { CONVERSAS_POR_PLANO, PACOTE_AVULSO, PLANOS_ORDEM, PLANO_LABEL, PRECO_MENSAL, type PlanoId } from "./planos";
import type { ResumoUso } from "./uso-ia";

/** Mensagens de atendimento que a Meta entrega de graça por número, por mês. */
export const META_FRANQUIA = 1000;
/** Tarifa Brasil por mensagem depois da franquia (conferida em 02/12/2026). */
export const META_TARIFA_SERVICO = 0.035;

export type Serie = {
  dias: { d: string; n: number }[];
  meses: { m: string; plano: number; extra: number }[];
  meta: { servico: number; utilidade: number; marketing: number; desde: string | null } | null;
  alerta: { codigo: number; em: string } | null;
  recarga: { ativa: boolean; teto: number; tentativas: number } | null;
};

export type Previsao =
  | { tipo: "cedo" }
  | { tipo: "acabou" }
  | { tipo: "acaba"; em: string }
  | { tipo: "sobra"; projetado: number };

const DIA = 24 * 60 * 60 * 1000;

/** Ritmo do mês: usa o primeiro dia com conversa, para quem entrou no meio do mês. */
export function prever(r: ResumoUso, serie: Serie | null, agora = Date.now()): Previsao {
  if (r.usado_plano >= r.limite) return { tipo: "acabou" };
  const mes = new Date(agora).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
  const primeiro = serie?.dias.find((x) => x.d.startsWith(mes) && x.n > 0)?.d ?? `${mes}-01`;
  const decorridos = (agora - Date.parse(`${primeiro}T00:00:00-03:00`)) / DIA;
  if (decorridos < 3 || r.usado_plano === 0) return { tipo: "cedo" };
  const ritmo = r.usado_plano / decorridos;
  const renova = Date.parse(r.renova_em);
  const acaba = agora + ((r.limite - r.usado_plano) / ritmo) * DIA;
  if (acaba < renova) return { tipo: "acaba", em: new Date(acaba).toISOString() };
  return { tipo: "sobra", projetado: Math.round(r.usado_plano + (ritmo * (renova - agora)) / DIA) };
}

/** Sugere o plano seguinte quando os pacotes avulsos sairiam mais caros que a diferença de mensalidade. */
export function sugerirPlano(plano: string, r: ResumoUso, p: Previsao, agora = Date.now()) {
  const i = PLANOS_ORDEM.indexOf(plano as PlanoId);
  const proximo = i >= 0 ? PLANOS_ORDEM[i + 1] : undefined;
  if (!proximo) return null;
  let excedente = r.usado_extra + r.usado_folga;
  if (p.tipo === "acaba") {
    const resta = Math.max(0, Date.parse(r.renova_em) - agora);
    // Sem piso de um dia aqui: perto do limite ele escondia o ritmo real e a sugestão sumia.
    const ateAcabar = Math.max(1, Date.parse(p.em) - agora);
    excedente = Math.max(excedente, Math.ceil(((r.limite - r.usado_plano) / ateAcabar) * (resta - ateAcabar)));
  }
  if (excedente <= 0) return null;
  const pacotes = Math.ceil(excedente / PACOTE_AVULSO.conversas);
  const custoPacotes = (pacotes * PACOTE_AVULSO.valorCentavos) / 100;
  const diferenca = PRECO_MENSAL[proximo] - PRECO_MENSAL[plano as PlanoId];
  if (custoPacotes <= diferenca) return null;
  return { nome: PLANO_LABEL[proximo], conversas: CONVERSAS_POR_PLANO[proximo], diferenca, custoPacotes };
}

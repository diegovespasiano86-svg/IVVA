// Regras da análise de custo e cache, cliente por cliente. Regras fixas: não usa IA nem gera custo.
import type { ModoCache } from "@/lib/cache-ia";
import { custoReais, teto, type Consumo, type Empresa } from "./dados";

export type LinhaConsumo = Consumo & { cc: boolean; seg: number };
export type DadosCache = { id: string; modo: ModoCache; respostas: number; seguidas: number; dias_de_uso: number; consumo: LinhaConsumo[] };

/** Parte do pacote que fica igual entre mensagens (usada enquanto não há medição com cache). */
const PARTE_FIXA = 0.88;
/** Chamadas à IA por resposta do robô (consultar agenda ou catálogo gera mais de uma). */
const CHAMADAS_POR_RESPOSTA = 1.4;
/** Abaixo desta parcela de chamadas em até 5 minutos o cache custa mais do que economiza. */
export const CORTE = 0.22;
/** Peso do que entra (instruções e conversa) no custo, quando ainda não há medição do cliente. */
const PESO_ENTRADA = 0.93;

/** Quanto custaria a mesma chamada sem cache: tudo que entrou ao preço cheio. */
export const semCache = (c: Consumo) => custoReais({ ...c, e: c.e + c.ce + c.cl, ce: 0, cl: 0 });
const soma = <T,>(l: T[], f: (x: T) => number) => l.reduce((t, x) => t + f(x), 0);

export type Recomendacao = { acao: string; porque: string; cor: "--tl" | "--am" | "--cr" | "--cyan" };

export type Analise = {
  e: Empresa; modo: ModoCache; respostas: number; porDia: number; chamadas: number;
  ritmo: number | null; confianca: "Alta" | "Média" | "Baixa" | "Sem dados";
  custo: number; porResposta: number; estimadoPelaMedia: boolean;
  projecao: number; projecaoComCache: number; economiaPrevista: number | null;
  economiaReal: number | null; chamadasComCache: number;
  rec: Recomendacao; alertas: string[];
};

/** Custo relativo da parte fixa com cache: reaproveitada custa 10%, gravada custa 125%. */
const fatorFixo = (h: number) => h * 0.1 + (1 - h) * 1.25;

export function analisar(e: Empresa, d: DadosCache | undefined, mediaPorChamada: number): Analise {
  const linhas = d?.consumo ?? [];
  const modo = d?.modo ?? "desligado";
  const respostas = d?.respostas ?? 0;
  const chamadas = soma(linhas, (l) => l.n);
  const doHistorico = respostas ? 1 - (1 - d!.seguidas / respostas) / CHAMADAS_POR_RESPOSTA : null;
  const ritmo = chamadas >= 20 ? soma(linhas, (l) => l.seg) / chamadas : doHistorico ?? (chamadas ? soma(linhas, (l) => l.seg) / chamadas : null);
  const confianca = chamadas >= 100 ? "Alta" : chamadas >= 20 || respostas >= 100 ? "Média" : chamadas || respostas ? "Baixa" : "Sem dados";

  const comCache = linhas.filter((l) => l.cc);
  const chamadasComCache = soma(comCache, (l) => l.n);
  const entradaCache = soma(comCache, (l) => l.e + l.ce + l.cl);
  const fixa = chamadasComCache >= 5 && entradaCache ? soma(comCache, (l) => l.ce + l.cl) / entradaCache : PARTE_FIXA;
  const base = soma(linhas, semCache);
  const entrada = soma(linhas, (l) => semCache({ ...l, s: 0 }));
  const pesoEntrada = base ? entrada / base : PESO_ENTRADA;
  const economiaPrevista = ritmo === null ? null : pesoEntrada * fixa * (1 - fatorFixo(ritmo));
  const baseReal = soma(comCache, semCache);
  const economiaReal = baseReal ? 1 - soma(comCache, custoReais) / baseReal : null;

  const estimadoPelaMedia = !chamadas;
  const porResposta = (chamadas ? base / chamadas : mediaPorChamada) * CHAMADAS_POR_RESPOSTA;
  const porDia = respostas ? respostas / Math.max(1, d!.dias_de_uso) : 0;
  const projecao = porDia * 30 * porResposta;
  const projecaoComCache = projecao * (1 - (economiaPrevista ?? 0));

  const r = (acao: string, porque: string, cor: Recomendacao["cor"]): Recomendacao => ({ acao, porque, cor });
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  let rec: Recomendacao;
  if (!respostas && !chamadas) rec = r("Colocar para usar", "Ainda não há respostas do robô: o cache não faz diferença agora.", "--cyan");
  else if (modo === "ligado") {
    if (economiaReal === null || chamadasComCache < 20) rec = r("Manter e observar", `Só ${chamadasComCache} chamada(s) com cache medidas até agora.`, "--am");
    else if (economiaReal <= 0) rec = r("Desligar", `Está custando ${pct(-economiaReal)} a mais do que sem cache.`, "--cr");
    else rec = r("Manter ligado", `Economia medida de ${pct(economiaReal)}.`, "--tl");
  } else if (modo === "simulador") {
    if (chamadasComCache >= 3 && (economiaReal ?? 0) > 0 && (ritmo ?? 0) > CORTE) rec = r("Pode ligar", `Teste com economia de ${pct(economiaReal!)}. Confira as respostas no simulador antes.`, "--tl");
    else rec = r("Testar mais no simulador", `${chamadasComCache} chamada(s) com cache até agora. Faça algumas perguntas seguidas.`, "--am");
  } else if (confianca === "Baixa") rec = r("Aguardar dados", (ritmo ?? 0) > CORTE ? "O ritmo parece favorável, mas a amostra é pequena. Pode testar no simulador." : "Amostra pequena para decidir.", "--am");
  else if ((ritmo ?? 0) <= CORTE || (economiaPrevista ?? 0) < 0.1) rec = r("Não ligar", "Mensagens muito espaçadas: o cache quase não seria reaproveitado.", "--cr");
  else rec = r("Testar no simulador", `Economia prevista de ${pct(economiaPrevista!)}.`, "--tl");

  const alertas: string[] = [];
  if (e.regras > 60) alertas.push(`Enxugar as regras (${e.regras}): encarecem cada resposta`);
  if (projecaoComCache > teto(e)) alertas.push("Mesmo com cache, a projeção passa do teto do plano");
  else if (projecao > teto(e)) alertas.push("Sem cache, a projeção passa do teto do plano");

  return { e, modo, respostas, porDia, chamadas, ritmo, confianca, custo: soma(linhas, custoReais), porResposta, estimadoPelaMedia, projecao, projecaoComCache, economiaPrevista, economiaReal, chamadasComCache, rec, alertas };
}

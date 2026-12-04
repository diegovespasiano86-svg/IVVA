// Formato do que a Ivva entende de um texto ou arquivo do dono, e as regras puras para limpar e juntar.
// Sem dependência de servidor: o navegador usa para a revisão e o servidor REVALIDA antes de gravar.
import { CATEGORIA_IDS, classificar, type CategoriaId } from "@/lib/blocos-conhecimento";

/** Tamanho de cada pedaço de texto salvo como bloco (o organizador lê textos de qualquer tamanho, em lotes). */
export const MAX_TEXTO_ORGANIZAR = 40_000;
/** Pedaços lidos em paralelo por pedido (cada pedido cabe no tempo do servidor). */
export const PARTES_POR_LOTE = 8;

export type ItemPlano = { nome: string; tipo: "servico" | "venda"; preco: number | null; duracao: number | null; categoria: string };
export type HorarioPlano = { dia: number; abre: string; fecha: string };
export type FatoPlano = { categoria: CategoriaId; texto: string };

export type Plano = {
  assistente: { nome: string; tom: string; horarioHumano: string; antecedenciaHoras: number | null };
  regras: string[];
  horarios: HorarioPlano[];
  itens: ItemPlano[];
  equipe: string[];
  fatos: FatoPlano[];
  naoPreenchido: string[];
};

export const planoVazio = (): Plano => ({
  assistente: { nome: "", tom: "", horarioHumano: "", antecedenciaHoras: null },
  regras: [],
  horarios: [],
  itens: [],
  equipe: [],
  fatos: [],
  naoPreenchido: [],
});

export const totalDoPlano = (p: Plano) =>
  [p.assistente.nome, p.assistente.tom, p.assistente.horarioHumano].filter(Boolean).length +
  (p.assistente.antecedenciaHoras === null ? 0 : 1) +
  p.regras.length +
  (p.horarios.length ? 1 : 0) +
  p.itens.length +
  p.equipe.length +
  p.fatos.length;

/** Chave para não repetir: sem acento, sem caixa, sem pontuação nas pontas. */
export const chaveTexto = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").replace(/[.;!\s]+$/, "").trim();

/**
 * Tudo o que veio do modelo do nicho no cadastro ("Descreva aqui...", "Aceitamos Pix...") é exemplo, não informação
 * do negócio: o robô nunca usa e a Ivva pergunta ao dono como se o assunto estivesse em branco.
 * Frase do modelo que o dono edita vira dele (tipo "texto").
 */
export const ehExemploGenerico = (_conteudo: string, tipo?: string | null) => tipo === "template";

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const numeroEntre = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;

function semRepetir<T>(itens: T[], chave: (i: T) => string, max: number): T[] {
  const vistos = new Set<string>();
  const saida: T[] = [];
  for (const i of itens) {
    const k = chave(i);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    saida.push(i);
    if (saida.length >= max) break;
  }
  return saida;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Aceita qualquer coisa (resposta da IA ou dados do navegador) e devolve um Plano seguro. */
export function normalizarPlano(bruto: unknown): Plano {
  const b = objeto(bruto);
  const a = objeto(b.assistente);
  const antecedencia = numeroEntre(a.antecedenciaHoras, 0, 720);

  const horarios = lista(b.horarios).map((h) => {
    const o = objeto(h);
    return { dia: numeroEntre(o.dia, 1, 7) ?? 0, abre: texto(o.abre, 5), fecha: texto(o.fecha, 5) };
  });

  const itens = lista(b.itens).map((i): ItemPlano => {
    const o = objeto(i);
    const preco = numeroEntre(o.preco, 0.01, 1_000_000);
    const duracao = numeroEntre(o.duracao, 1, 1440);
    return {
      nome: texto(o.nome, 120),
      tipo: o.tipo === "venda" ? "venda" : "servico",
      preco: preco === null ? null : Math.round(preco * 100) / 100,
      duracao: duracao === null ? null : Math.round(duracao),
      categoria: texto(o.categoria, 60),
    };
  });

  const fatos = lista(b.fatos).map((f): FatoPlano => {
    const o = objeto(f);
    const t = texto(o.texto, 2000);
    const c = String(o.categoria ?? "");
    // Preços ficam no Catálogo: o que a IA chamar de "precos" vai para Serviços.
    return { texto: t, categoria: c !== "precos" && CATEGORIA_IDS.includes(c) ? (c as CategoriaId) : classificar(t) };
  });

  return {
    assistente: {
      nome: texto(a.nome, 60),
      tom: texto(a.tom, 300),
      horarioHumano: texto(a.horarioHumano, 200),
      antecedenciaHoras: antecedencia === null ? null : Math.round(antecedencia),
    },
    regras: semRepetir(lista(b.regras).map((r) => texto(r, 600).replace(/\s*\n\s*/g, " ")), chaveTexto, 500),
    horarios: semRepetir(
      horarios.filter((h) => h.dia > 0 && HHMM.test(h.abre) && HHMM.test(h.fecha) && h.fecha > h.abre),
      (h) => String(h.dia),
      7,
    ).sort((x, y) => x.dia - y.dia),
    itens: semRepetir(itens, (i) => (i.nome ? `${i.tipo}|${chaveTexto(i.nome)}` : ""), 3000),
    equipe: semRepetir(lista(b.equipe).map((n) => texto(n, 80)), chaveTexto, 100),
    fatos: semRepetir(fatos, (f) => chaveTexto(f.texto), 5000),
    naoPreenchido: semRepetir(lista(b.naoPreenchido).map((n) => texto(n, 160)), chaveTexto, 200),
  };
}

/** Junta as partes de um texto grande lido em pedaços: o primeiro valor preenchido vence. */
export function juntarPlanos(partes: Plano[]): Plano {
  const primeiro = (f: (p: Plano) => string) => partes.map(f).find(Boolean) ?? "";
  // Item repetido em duas partes: fica o que tem preço.
  const itens = partes.flatMap((p) => p.itens).sort((x, y) => Number(y.preco !== null) - Number(x.preco !== null));
  return normalizarPlano({
    assistente: {
      nome: primeiro((p) => p.assistente.nome),
      tom: primeiro((p) => p.assistente.tom),
      horarioHumano: primeiro((p) => p.assistente.horarioHumano),
      antecedenciaHoras: partes.map((p) => p.assistente.antecedenciaHoras).find((v) => v !== null) ?? null,
    },
    regras: partes.flatMap((p) => p.regras),
    horarios: partes.flatMap((p) => p.horarios),
    itens,
    equipe: partes.flatMap((p) => p.equipe),
    fatos: partes.flatMap((p) => p.fatos),
    naoPreenchido: partes.flatMap((p) => p.naoPreenchido),
  });
}

/** Quebra o texto em pedaços por parágrafo/linha, para a IA ler em paralelo sem estourar o tempo. */
export function dividirEmPartes(t: string, max = 3500): string[] {
  const partes: string[] = [];
  let atual = "";
  for (const linha of t.split("\n")) {
    for (let i = 0; i === 0 || i < linha.length; i += max) {
      const pedaco = linha.slice(i, i + max);
      if (atual && atual.length + pedaco.length + 1 > max) {
        partes.push(atual);
        atual = "";
      }
      atual += (atual ? "\n" : "") + pedaco;
    }
  }
  if (atual.trim()) partes.push(atual);
  return partes;
}

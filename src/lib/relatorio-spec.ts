// Relatórios com a Ivva: o dono escreve o que quer ver, a IA devolve só um "pedido estruturado" (spec)
// e ESTE código executa sobre os dados do próprio negócio. A IA nunca escreve SQL nem lê dados:
// só escolhe fonte, filtros, colunas e agrupamento dentre as opções abaixo.
import type { Celula, Dataset } from "@/lib/relatorios";

export const FONTES = ["clientes", "conversas", "agendamentos", "pagamentos"] as const;
export type Fonte = (typeof FONTES)[number];

export const NOME_FONTE: Record<Fonte, string> = {
  clientes: "Clientes",
  conversas: "Conversas",
  agendamentos: "Agendamentos",
  pagamentos: "Vendas e pagamentos",
};

/** Colunas que cada fonte tem (iguais às da exportação) e quais são numéricas. */
export const COLUNAS: Record<Fonte, { todas: string[]; numericas: string[] }> = {
  clientes: {
    todas: ["Cadastro", "Nome", "Telefone", "E-mail", "Instagram", "Fase do funil", "Como conheceu", "Relacionamento", "Aceita mensagens automáticas"],
    numericas: [],
  },
  conversas: { todas: ["Data", "Cliente", "Telefone", "Situação", "Motivo do encaminhamento"], numericas: [] },
  agendamentos: {
    todas: ["Data e hora", "Cliente", "Telefone", "Serviço", "Profissional", "Situação", "Origem", "Duração (min)"],
    numericas: ["Duração (min)"],
  },
  pagamentos: {
    todas: ["Data", "Cliente", "Profissional", "Forma de pagamento", "Valor total (R$)", "Desconto (R$)", "Comissão (R$)", "Sinal pago (R$)"],
    numericas: ["Valor total (R$)", "Desconto (R$)", "Comissão (R$)", "Sinal pago (R$)"],
  },
};

export const OPERADORES = ["=", "!=", "contém", "não contém", ">", "<", "vazio", "preenchido"] as const;
export type Operador = (typeof OPERADORES)[number];
export const GRAFICOS = ["barras", "linha", "pizza", "tabela"] as const;
export type Grafico = (typeof GRAFICOS)[number];
export const PERIODOS_SPEC = ["7d", "30d", "90d", "mes"] as const;
export type PeriodoSpec = (typeof PERIODOS_SPEC)[number];

export type Filtro = { campo: string; op: Operador; valor: string };
export type Spec = {
  titulo: string;
  fonte: Fonte;
  periodo: PeriodoSpec;
  filtros: Filtro[];
  colunas: string[];
  /** Coluna para agrupar (conta ou soma por valor). Vazio = lista simples de linhas. */
  agrupar: string | null;
  /** Coluna numérica a somar em cada grupo. Vazio = contar linhas. */
  somar: string | null;
  grafico: Grafico;
  limite: number;
};

export type Resultado = {
  total: number;
  /** Quando agrupado: um item por grupo, do maior para o menor. */
  grupos: { rotulo: string; valor: number }[] | null;
  colunas: string[];
  linhas: Celula[][];
  truncado: boolean;
};

const MAX_LINHAS = 200;

function texto(v: unknown, max: number, padrao = ""): string {
  return typeof v === "string" ? v.trim().slice(0, max) : padrao;
}

/** Aceita qualquer coisa que a IA devolva e sempre sai com um spec válido (ou lança erro em português). */
export function normalizarSpec(bruto: unknown): Spec {
  const b = (bruto ?? {}) as Record<string, unknown>;
  const fonte = FONTES.find((f) => f === b.fonte);
  if (!fonte) throw new Error("Não entendi de qual área vem esse relatório. Tente citar clientes, conversas, agendamentos ou vendas.");
  const cols = COLUNAS[fonte];

  const filtros: Filtro[] = (Array.isArray(b.filtros) ? b.filtros : [])
    .map((f): Filtro | null => {
      const o = (f ?? {}) as Record<string, unknown>;
      const campo = cols.todas.find((c) => c === o.campo);
      const op = OPERADORES.find((x) => x === o.op);
      if (!campo || !op) return null;
      return { campo, op, valor: texto(o.valor, 80) };
    })
    .filter((f): f is Filtro => f !== null)
    .slice(0, 5);

  const colunas = (Array.isArray(b.colunas) ? b.colunas : []).filter((c): c is string => typeof c === "string" && cols.todas.includes(c)).slice(0, 8);
  const agrupar = cols.todas.find((c) => c === b.agrupar) ?? null;
  const somar = agrupar ? (cols.numericas.find((c) => c === b.somar) ?? null) : null;
  const periodo = PERIODOS_SPEC.find((p) => p === b.periodo) ?? "30d";
  const grafico = GRAFICOS.find((g) => g === b.grafico) ?? (agrupar ? "barras" : "tabela");
  const limite = Math.min(MAX_LINHAS, Math.max(5, Number(b.limite) || 50));

  return {
    titulo: texto(b.titulo, 80, "Meu relatório") || "Meu relatório",
    fonte,
    periodo,
    filtros,
    colunas: colunas.length ? colunas : cols.todas.slice(0, 5),
    agrupar,
    somar,
    grafico: agrupar ? (grafico === "tabela" ? "tabela" : grafico) : "tabela",
    limite,
  };
}

function ehVazio(v: Celula): boolean {
  return v === null || v === undefined || String(v).trim() === "";
}

function passa(v: Celula, f: Filtro): boolean {
  const t = ehVazio(v) ? "" : String(v).toLowerCase();
  const alvo = f.valor.toLowerCase();
  switch (f.op) {
    case "=": return t === alvo;
    case "!=": return t !== alvo;
    case "contém": return t.includes(alvo);
    case "não contém": return !t.includes(alvo);
    case "vazio": return t === "";
    case "preenchido": return t !== "";
    case ">":
    case "<": {
      const a = Number(String(v).replace(",", "."));
      const b = Number(f.valor.replace(",", "."));
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      return f.op === ">" ? a > b : a < b;
    }
  }
}

/** Executa o spec sobre as linhas já carregadas do negócio (RLS isola o negócio de quem pediu). */
export function executarSpec(spec: Spec, ds: Dataset): Resultado {
  const idx = (nome: string) => ds.colunas.indexOf(nome);
  const linhas = ds.linhas.filter((l) => spec.filtros.every((f) => idx(f.campo) >= 0 && passa(l[idx(f.campo)], f)));

  if (spec.agrupar) {
    const ia = idx(spec.agrupar);
    const is = spec.somar ? idx(spec.somar) : -1;
    const mapa = new Map<string, number>();
    for (const l of linhas) {
      const chave = ehVazio(l[ia]) ? "(não informado)" : String(l[ia]).slice(0, 60);
      const inc = is >= 0 ? Number(l[is]) || 0 : 1;
      mapa.set(chave, (mapa.get(chave) ?? 0) + inc);
    }
    const grupos = [...mapa.entries()]
      .map(([rotulo, valor]) => ({ rotulo, valor: Math.round(valor * 100) / 100 }))
      .sort((a, b) => b.valor - a.valor);
    return {
      total: linhas.length,
      grupos: grupos.slice(0, 12),
      colunas: [spec.agrupar, spec.somar ? `Soma de ${spec.somar}` : "Quantidade"],
      linhas: grupos.slice(0, 50).map((g) => [g.rotulo, g.valor]),
      truncado: grupos.length > 12,
    };
  }

  const cols = spec.colunas.map(idx).filter((i) => i >= 0);
  return {
    total: linhas.length,
    grupos: null,
    colunas: cols.map((i) => ds.colunas[i]),
    linhas: linhas.slice(0, spec.limite).map((l) => cols.map((i) => l[i])),
    truncado: linhas.length > spec.limite,
  };
}

/** Diz em palavras o que o relatório está filtrando, para o dono conferir. */
export function descreverFiltros(spec: Spec): string {
  const per = { "7d": "últimos 7 dias", "30d": "últimos 30 dias", "90d": "últimos 90 dias", mes: "este mês" }[spec.periodo];
  const f = spec.filtros.map((x) => (x.op === "vazio" || x.op === "preenchido" ? `${x.campo} ${x.op}` : `${x.campo} ${x.op} “${x.valor}”`));
  return [per, ...f].join(" · ");
}

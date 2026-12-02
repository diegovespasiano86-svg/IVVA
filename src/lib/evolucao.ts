// Evolução do negócio: números que o administrador informa (marco zero, mês e revisão de 6 meses)
// e o que a ivva registra sozinha. Serve a tela do cliente e o painel de diagnósticos da ivva.

export type Campo = { id: string; rotulo: string; formato: "brl" | "numero" | "nota"; dica?: string; mensal?: boolean };

export const CAMPOS: Campo[] = [
  { id: "faturamento", rotulo: "Faturamento no mês", formato: "brl", dica: "Valor total que o negócio vendeu", mensal: true },
  { id: "clientes_ativos", rotulo: "Clientes ativos", formato: "numero" },
  { id: "clientes_novos", rotulo: "Clientes novos no mês", formato: "numero" },
  { id: "ticket", rotulo: "Gasto médio por cliente", formato: "brl" },
  { id: "leads_mes", rotulo: "Interessados (leads) no mês", formato: "numero" },
  { id: "atendimentos_mes", rotulo: "Atendimentos no mês", formato: "numero" },
  { id: "equipe", rotulo: "Pessoas na equipe", formato: "numero" },
  { id: "investimento_marketing", rotulo: "Investimento em divulgação no mês", formato: "brl" },
  { id: "nota_google", rotulo: "Nota no Google", formato: "nota", dica: "De 0 a 5" },
  { id: "avaliacoes_google", rotulo: "Avaliações no Google", formato: "numero" },
  { id: "seguidores_instagram", rotulo: "Seguidores no Instagram", formato: "numero" },
];

export const PRECO_PLANO: Record<string, number> = { essencial: 297, profissional: 447, completo: 597 };

export type Numeros = Record<string, number>;
export type Foto = { id: string; tipo: "marco_zero" | "mensal" | "revisao"; referencia: string; numeros: Numeros; observacao: string | null; pela_ivva: boolean; created_at: string };
export type Mes = { mes: string; contatos: number; conversas: number; respostas_ia: number; agendamentos: number; vendas: number; automacoes: number; avaliacoes: number; nota: number | null };
export type AnaliseMensal = { resumo: string; avancos: string[]; atencao: string[]; plano_do_mes: string[]; faltam_dados: string[] };
export type DadosEvolucao = {
  negocio: { id: string; nome: string; plano: string | null; desde: string };
  respostas: Record<string, string | string[]> | null;
  fotos: Foto[];
  meses: Mes[] | null;
  totais: { contatos: number; leads: number; clientes: number };
  analises: { referencia: string; analise: AnaliseMensal; created_at: string }[];
};

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export const formatar = (v: number | undefined | null, f: Campo["formato"]) => (v === undefined || v === null ? "—" : f === "brl" ? brl.format(v) : num.format(v));

/** "R$ 12.500,50" -> 12500.5; vazio ou inválido -> null. */
export function lerNumero(texto: string): number | null {
  let s = texto.replace(/[^0-9,.]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const dataBR = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

/** Para cada campo: o valor do marco zero e o informado mais recentemente depois dele. */
export function comparar(fotos: Foto[]) {
  const zero = fotos.find((f) => f.tipo === "marco_zero") ?? null;
  const depois = fotos.filter((f) => f.tipo !== "marco_zero").sort((a, b) => a.referencia.localeCompare(b.referencia) || a.created_at.localeCompare(b.created_at));
  const linhas = CAMPOS.map((c) => {
    const antes = zero?.numeros[c.id];
    const hoje = [...depois].reverse().find((f) => f.numeros[c.id] !== undefined)?.numeros[c.id];
    const variacao = antes && hoje !== undefined ? ((hoje - antes) / antes) * 100 : null;
    return { campo: c, antes, hoje, variacao };
  });
  return { zero, depois, linhas };
}

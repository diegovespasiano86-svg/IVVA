// Regras puras do Financeiro: planilha padrão de lançamentos e leitura da linha digitável do boleto.
import { lerNumero } from "./catalogo-importacao";
import { lerCsv } from "./clientes";
import { lerDataVenda } from "./vendas-importacao";

export type Lancamento = { tipo: "pagar" | "receber"; data: string; descricao: string; categoria: string; valor: number; pago: boolean };

export const CABECALHO_MODELO = "tipo;data;descricao;categoria;valor;situacao";
export const MODELO_LANCAMENTOS = [
  CABECALHO_MODELO,
  "entrada;01/12/2026;Venda registrada em outro sistema;Vendas;164,50;pago",
  "entrada;10/12/2026;Venda a prazo - Cliente Exemplo;Vendas;300,00;pendente",
  "saida;05/12/2026;Aluguel;Aluguel;1200,00;pendente",
].join("\r\n");

const limpo = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Lê a planilha padrão (ou parecida: acha as colunas pelo título). Linhas sem data ou valor ficam de fora. */
export function lerLancamentos(texto: string): { itens: Lancamento[]; recusadas: number } {
  const linhas = lerCsv(texto);
  if (!linhas.length) return { itens: [], recusadas: 0 };
  const titulos = linhas[0].map(limpo);
  const temTitulo = titulos.some((t) => t.includes("valor"));
  const col = (nome: string, padrao: number) => {
    const i = titulos.findIndex((t) => t.includes(nome));
    return temTitulo && i >= 0 ? i : padrao;
  };
  const c = { tipo: col("tipo", 0), data: col("data", 1), descricao: col("descri", 2), categoria: col("categ", 3), valor: col("valor", 4), situacao: col("situa", 5) };
  let recusadas = 0;
  const itens: Lancamento[] = [];
  for (const l of linhas.slice(temTitulo ? 1 : 0, 1001)) {
    const data = lerDataVenda(l[c.data]);
    const bruto = String(l[c.valor] ?? "");
    const valor = lerNumero(bruto.replace("-", ""));
    if (!data || valor === null || valor <= 0 || valor > 10_000_000) {
      recusadas++;
      continue;
    }
    const tipo = /saida|pagar|despesa/.test(limpo(l[c.tipo] ?? "")) || bruto.includes("-") ? "pagar" : "receber";
    const situacao = limpo(l[c.situacao] ?? "");
    itens.push({
      tipo,
      data,
      descricao: String(l[c.descricao] ?? "").trim().slice(0, 200) || (tipo === "pagar" ? "Despesa" : "Receita"),
      categoria: String(l[c.categoria] ?? "").trim().slice(0, 60),
      valor: Math.round(valor * 100) / 100,
      pago: /^(pago|paga|recebido|recebida|sim)/.test(situacao),
    });
  }
  return { itens, recusadas };
}

/** Valor e vencimento a partir da linha digitável (47 números) de um boleto bancário. */
export function lerBoleto(linha: string): { valor: number | null; vencimento: string | null } | null {
  const d = linha.replace(/\D/g, "");
  if (d.length !== 47) return null;
  const fator = Number(d.slice(33, 37));
  const valor = Number(d.slice(37)) / 100;
  // O fator voltou a 1000 em 22/02/2025.
  const vencimento = fator >= 1000 ? new Date(Date.UTC(2025, 1, 22) + (fator - 1000) * 86400000).toISOString().slice(0, 10) : null;
  return { valor: valor > 0 ? valor : null, vencimento };
}

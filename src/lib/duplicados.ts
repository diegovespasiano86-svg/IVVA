// Auditoria da Ivva: acha informações iguais ou parecidas para o dono decidir qual vale.
// Regras puras e sem custo de IA; usadas no navegador (popup) e testáveis fora do app.
import { chaveTexto, type Plano } from "@/lib/organizador-plano";
import { LIMITE_TEXTO_LONGO } from "@/lib/blocos-conhecimento";

export type Informacao = {
  /** Identifica a origem: "b:<id>" base, "r:<texto>" regra, "nf:<n>" / "nr:<n>" novas, "p:<id>" catálogo. */
  chave: string;
  grupo: "fato" | "regra" | "preco";
  texto: string;
  rotulo: string;
};

export type Par = {
  /** Mesmo par de textos = mesmo id, para lembrar quando o dono disse que são diferentes. */
  id: string;
  a: Informacao;
  b: Informacao;
  igual: boolean;
  precoDiferente: boolean;
  sugerido: "a" | "b";
  /** Repetição clara: pode aplicar a sugestão em lote. */
  seguro: boolean;
};

export type Escolha = "a" | "b" | "ambos";

export type DadosAtuais = {
  base: { id: string; texto: string }[];
  regras: string[];
  produtos: { id: string; nome: string; tipo: string; preco: number }[];
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const VAZIAS = new Set(
  "a o as os um uma uns umas de da do das dos em na no nas nos e ou com sem por para pra que se ao aos como mais sua seu suas seus esse essa este esta isso ele ela tem sao ser todo toda todos todas nosso nossa temos".split(" "),
);

/** Palavra reduzida (sem acento e sem plural simples). */
export const raiz = (p: string) => {
  const s = semAcento(p).replace(/[^a-z0-9]/g, "");
  return s.length > 3 && s.endsWith("s") ? s.slice(0, -1) : s;
};

const palavras = (t: string) =>
  new Set(
    t
      .split(/[^\p{L}\p{N}]+/u)
      .map(raiz)
      .filter((p) => (p.length > 1 || /\d/.test(p)) && !VAZIAS.has(p)),
  );

/** "Floresta Negra: ..." ou "Floresta Negra (shake...) – R$ 59" → "floresta negra". */
function titulo(t: string): string | null {
  const m = t.match(/^\s*([^:(\n–—]{2,60}?)\s*(?::|\(| – | — | - )/);
  if (!m || m[1].trim().split(/\s+/).length > 6) return null;
  return chaveTexto(m[1]);
}

// Respostas ensinadas ("Quando o cliente perguntar algo como X, responda: Y") só repetem se a PERGUNTA repetir.
const RESPOSTA = /^quando o cliente perguntar algo como\s*[“"]([\s\S]*?)[”"]\s*,?\s*responda/i;

const precos = (t: string) => new Set([...t.matchAll(/r\$\s?(\d+(?:[.,]\d{1,2})?)/gi)].map((m) => Number(m[1].replace(",", "."))));

type Medida = { info: Informacao; chave: string; titulo: string | null; pergunta: boolean; palavras: Set<string>; precos: Set<number> };

function medir(info: Informacao): Medida {
  const pergunta = info.texto.match(RESPOSTA)?.[1];
  return {
    info,
    chave: chaveTexto(info.texto),
    titulo: pergunta ? null : titulo(info.texto),
    pergunta: Boolean(pergunta),
    palavras: palavras(pergunta ?? info.texto),
    precos: precos(info.texto),
  };
}

const idDoPar = (a: string, b: string) => [a, b].sort().join("||");

/** `a` é a informação que já existia (ou a mais antiga); `b`, a nova. */
function comparar(x: Medida, y: Medida): Par | null {
  if (x.info.grupo !== y.info.grupo || x.pergunta !== y.pergunta) return null;
  const igual = x.chave === y.chave;
  let comuns = 0;
  for (const p of x.palavras) if (y.palavras.has(p)) comuns++;
  const menor = Math.min(x.palavras.size, y.palavras.size);
  const contem = menor ? comuns / menor : 0;
  const mistura = comuns / (x.palavras.size + y.palavras.size - comuns || 1);
  const mesmoTitulo = x.titulo !== null && x.titulo === y.titulo;

  if (!igual) {
    if (mesmoTitulo) {
      if (contem < 0.25) return null;
    } else if (x.titulo && y.titulo) {
      // Produtos diferentes costumam ter descrições parecidas: só quase idênticos.
      if (mistura < 0.75) return null;
    } else if (menor < 5 || (contem < 0.75 && mistura < 0.55)) return null;
  }

  const sobra = (de: Set<number>, em: Set<number>) => [...de].some((v) => !em.has(v));
  const precoDiferente = sobra(x.precos, y.precos) && sobra(y.precos, x.precos);
  // Sugestão: quem tem preço; com preços diferentes, o mais novo; senão, o mais completo.
  let sugerido: "a" | "b";
  if (igual) sugerido = "a";
  else if (precoDiferente) sugerido = "b";
  else if (x.precos.size !== y.precos.size) sugerido = x.precos.size > y.precos.size ? "a" : "b";
  else sugerido = x.palavras.size >= y.palavras.size ? "a" : "b";
  const descartado = sugerido === "a" ? y : x;
  const seguro = igual || (mesmoTitulo && !precoDiferente && comuns / (descartado.palavras.size || 1) >= 0.6);

  return { id: idDoPar(x.chave, y.chave), a: x.info, b: y.info, igual, precoDiferente, sugerido, seguro };
}

const ordenar = (pares: Par[]) => pares.sort((x, y) => Number(y.seguro) - Number(x.seguro) || Number(y.igual) - Number(x.igual));

const daBase = (base: DadosAtuais["base"], rotulo: string): Informacao[] =>
  base.filter((e) => e.texto.length <= LIMITE_TEXTO_LONGO).map((e) => ({ chave: `b:${e.id}`, grupo: "fato", texto: e.texto, rotulo }));

const daRegra = (regras: string[], rotulo: string): Informacao[] => regras.map((r) => ({ chave: `r:${chaveTexto(r)}`, grupo: "regra", texto: r, rotulo }));

/** Repetições dentro do que já está cadastrado. A base deve vir da mais antiga para a mais nova. */
export function paresDoCadastro(base: DadosAtuais["base"], regras: string[]): Par[] {
  const itens = [...daBase(base, "Na base de conhecimento"), ...daRegra(regras, "Nas regras do robô")].map(medir);
  const pares: Par[] = [];
  for (let i = 0; i < itens.length; i++) {
    for (let j = i + 1; j < itens.length; j++) {
      const p = comparar(itens[i], itens[j]);
      // Regras com o mesmo texto têm a mesma chave: não há como tirar só uma por aqui.
      if (p && p.a.chave !== p.b.chave) pares.push(p);
    }
  }
  return ordenar(pares);
}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** O que vai ser cadastrado contra o que já existe (e contra ele mesmo). */
export function paresDoPlano(plano: Plano, atuais: DadosAtuais): Par[] {
  const antigas = [...daBase(atuais.base, "Já cadastrado"), ...daRegra(atuais.regras, "Regra já cadastrada")].map(medir);
  const novas = [
    ...plano.fatos.map((f, i): Informacao => ({ chave: `nf:${i}`, grupo: "fato", texto: f.texto, rotulo: "Novo" })),
    ...plano.regras.map((r, i): Informacao => ({ chave: `nr:${i}`, grupo: "regra", texto: r, rotulo: "Regra nova" })),
  ]
    .filter((n) => n.texto.trim())
    .map(medir);

  const pares: Par[] = [];
  novas.forEach((nova, i) => {
    for (const outra of [...antigas, ...novas.slice(0, i)]) {
      const p = comparar(outra, nova);
      // Texto idêntico não precisa de pergunta: a gravação já pula.
      if (p && !p.igual) pares.push(p);
    }
  });

  // Mesmo item no catálogo com outro preço.
  const nome = (tipo: string, n: string) => `${tipo === "servico" ? "servico" : "venda"}|${chaveTexto(n)}`;
  const catalogo = new Map(atuais.produtos.map((p) => [nome(p.tipo, p.nome), p]));
  plano.itens.forEach((item, i) => {
    const atual = catalogo.get(nome(item.tipo, item.nome));
    if (!atual || item.preco === null || Math.abs(Number(atual.preco) - item.preco) < 0.005) return;
    const a: Informacao = { chave: `p:${atual.id}`, grupo: "preco", texto: `${atual.nome}: ${reais(Number(atual.preco))}`, rotulo: "Preço no catálogo hoje" };
    const b: Informacao = { chave: `np:${i}`, grupo: "preco", texto: `${item.nome}: ${reais(item.preco)}`, rotulo: "Preço novo" };
    pares.push({ id: idDoPar(chaveTexto(a.texto), chaveTexto(b.texto)), a, b, igual: false, precoDiferente: true, sugerido: "b", seguro: false });
  });

  return ordenar(pares);
}

/** Pula pares em que um dos lados já foi retirado por uma escolha anterior. */
export const proximoPar = (pares: Par[], de: number, retirados: Set<string>) => {
  let i = de;
  while (i < pares.length && (retirados.has(pares[i].a.chave) || retirados.has(pares[i].b.chave))) i++;
  return i;
};

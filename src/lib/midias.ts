// Fotos e vídeos que o robô envia. Os limites daqui são os da tela; o banco confere de novo
// (supabase-migrations/2026-11-29_midias_do_robo.sql). Mudou um, mude o outro.

export const BUCKET_MIDIAS = "midias";
export const MAX_FOTO_ORIGINAL_MB = 15;
export const MAX_VIDEO_MB = 16;
export const MAX_TOTAL_MB = 100;
export const LIMITES = {
  /** por negócio */
  total: { foto: 50, video: 3 },
  /** apresentação da empresa */
  empresa: { foto: 6, video: 3 },
  /** cada produto ou serviço */
  item: { foto: 1, video: 1 },
} as const;
/** Máximo de arquivos que o robô manda numa mesma resposta. */
export const MAX_ENVIO_POR_RESPOSTA = 2;

export type TipoMidia = "foto" | "video";

export const SITUACOES = [
  { id: "pediu", titulo: "Cliente pede para ver", quando: "o cliente pede foto ou vídeo, ou aceita ver um" },
  { id: "pergunta", titulo: "Pergunta sobre um produto", quando: "o cliente pergunta sobre um produto ou serviço (preço, sabor, peso, como é)" },
  { id: "pedido", titulo: "Vai fazer o pedido", quando: "o cliente vai fazer o pedido e é preciso confirmar qual é o item" },
  { id: "sugestao", titulo: "Robô sugere um produto", quando: "você sugere um produto ou serviço" },
  { id: "empresa", titulo: "Quer conhecer a empresa", quando: "o cliente quer conhecer a empresa" },
] as const;

export type Situacao = (typeof SITUACOES)[number]["id"];
export type Regras = Record<Situacao, Record<TipoMidia, boolean>> & { perguntar_video: boolean };

export const REGRAS_PADRAO: Regras = {
  pediu: { foto: true, video: true },
  pergunta: { foto: true, video: false },
  pedido: { foto: false, video: false },
  sugestao: { foto: true, video: false },
  empresa: { foto: true, video: true },
  perguntar_video: true,
};

/** O que veio do banco, completado com o padrão. */
export function lerRegras(salvo: unknown): Regras {
  const s = (salvo && typeof salvo === "object" ? salvo : {}) as Partial<Record<string, unknown>>;
  const regras = structuredClone(REGRAS_PADRAO);
  for (const { id } of SITUACOES) {
    const v = s[id] as Partial<Record<TipoMidia, unknown>> | undefined;
    if (typeof v?.foto === "boolean") regras[id].foto = v.foto;
    if (typeof v?.video === "boolean") regras[id].video = v.video;
  }
  if (typeof s.perguntar_video === "boolean") regras.perguntar_video = s.perguntar_video;
  return regras;
}

export function algumEnvioLigado(r: Regras): boolean {
  return SITUACOES.some(({ id }) => r[id].foto || r[id].video);
}

/** Texto das regras do dono para as instruções do robô. */
export function descreverRegras(r: Regras): string {
  return SITUACOES.map(({ id, quando }) => {
    const o = [r[id].foto ? "foto" : "", r[id].video ? "vídeo" : ""].filter(Boolean).join(" e ");
    return `- situacao "${id}" (${quando}): ${o ? `envie ${o}` : "não envie nada"}`;
  }).join("\n") + (r.perguntar_video ? "\nAntes de mandar um vídeo que o cliente não pediu, pergunte se ele quer ver; se aceitar, use situacao \"pediu\"." : "");
}

export type MidiaDoNegocio = {
  id: string;
  tipo: TipoMidia;
  path: string;
  legenda: string | null;
  product_id: string | null;
  nome: string | null;
  preco: number | string | null;
};

export type MidiaParaEnviar = {
  tipo: TipoMidia;
  url: string;
  legenda: string;
  /** Linha gravada no histórico da conversa depois do envio (o robô a lê para não repetir). */
  registro: string;
};

export function urlDaMidia(supabaseUrl: string, path: string): string {
  return `${supabaseUrl}/storage/v1/object/public/${BUCKET_MIDIAS}/${path}`;
}

const dinheiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function prepararEnvio(m: MidiaDoNegocio, supabaseUrl: string): MidiaParaEnviar {
  const preco = Number(m.preco ?? 0);
  const legenda = m.product_id
    ? [m.nome, preco > 0 ? dinheiro.format(preco) : "", m.legenda].filter(Boolean).join(" · ")
    : (m.legenda ?? "");
  const assunto = m.product_id ? (m.nome ?? "item") : (m.legenda || "apresentação da empresa");
  return {
    tipo: m.tipo,
    url: urlDaMidia(supabaseUrl, m.path),
    legenda,
    registro: `📎 ${m.tipo === "foto" ? "Foto enviada" : "Vídeo enviado"}: ${assunto} (${m.id.slice(0, 6)})`,
  };
}

/** Lista curta que entra nas instruções do robô, para ele saber o que existe. */
export function descreverMidias(midias: MidiaDoNegocio[]): string {
  const grupos = new Map<string, { nome: string; foto: number; video: number; legendas: string[] }>();
  for (const m of midias) {
    const alvo = m.product_id ?? "empresa";
    const g = grupos.get(alvo) ?? { nome: m.product_id ? (m.nome ?? "item") : "Apresentação da empresa", foto: 0, video: 0, legendas: [] };
    g[m.tipo]++;
    if (!m.product_id && m.legenda) g.legendas.push(m.legenda);
    grupos.set(alvo, g);
  }
  return [...grupos]
    .slice(0, 80)
    .map(([alvo, g]) => `- alvo "${alvo}": ${g.nome} (${[g.foto ? `${g.foto} foto(s)` : "", g.video ? `${g.video} vídeo(s)` : ""].filter(Boolean).join(", ")})${g.legendas.length ? ` — mostra: ${g.legendas.join("; ")}` : ""}`)
    .join("\n");
}

/** Escolhe o que enviar: respeita o teto por resposta e não repete o que já foi, salvo se o cliente pedir de novo. */
export function escolherMidias(params: {
  midias: MidiaDoNegocio[];
  alvo: string;
  tipo: TipoMidia;
  historico: { conteudo: string }[];
  jaNaFila: MidiaParaEnviar[];
  pediuDeNovo: boolean;
  supabaseUrl: string;
  situacao: Situacao;
  regras: Regras;
}): { escolhidas: MidiaParaEnviar[]; motivo?: "desligado" | "perguntar" | "nao_existe" | "ja_enviado" | "limite" } {
  const { regras, situacao, tipo } = params;
  // Aceitar um vídeo oferecido conta como "pediu", mesmo que o dono só tenha ligado vídeo em outra situação.
  const aceitouOferta = situacao === "pediu" && tipo === "video" && regras.perguntar_video && SITUACOES.some(({ id }) => regras[id].video);
  if (!regras[situacao][tipo] && !aceitouOferta) return { escolhidas: [], motivo: "desligado" };
  const doAlvo = params.midias.filter((m) => (m.product_id ?? "empresa") === params.alvo && m.tipo === params.tipo);
  if (doAlvo.length === 0) return { escolhidas: [], motivo: "nao_existe" };
  const novas = doAlvo
    .map((m) => prepararEnvio(m, params.supabaseUrl))
    .filter((m) => !params.jaNaFila.some((f) => f.url === m.url))
    .filter((m) => params.pediuDeNovo || !params.historico.some((h) => h.conteudo === m.registro));
  if (novas.length === 0) return { escolhidas: [], motivo: "ja_enviado" };
  if (tipo === "video" && regras.perguntar_video && situacao !== "pediu") return { escolhidas: [], motivo: "perguntar" };
  const vagas = MAX_ENVIO_POR_RESPOSTA - params.jaNaFila.length;
  if (vagas <= 0) return { escolhidas: [], motivo: "limite" };
  return { escolhidas: novas.slice(0, params.tipo === "video" ? 1 : vagas) };
}

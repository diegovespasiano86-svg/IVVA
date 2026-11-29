// Fotos e vídeos que o robô envia. Os limites daqui são os da tela; o banco confere de novo
// (supabase-migrations/2026-11-29_midias_do_robo.sql). Mudou um, mude o outro.

export const BUCKET_MIDIAS = "midias";
export const MAX_FOTO_ORIGINAL_MB = 15;
export const MAX_VIDEO_MB = 16;
export const MAX_TOTAL_MB = 300;
export const LIMITES = {
  item: { foto: 3, video: 1 },
  empresa: { foto: 6, video: 2 },
} as const;
/** Máximo de arquivos que o robô manda numa mesma resposta. */
export const MAX_ENVIO_POR_RESPOSTA = 3;

export type TipoMidia = "foto" | "video";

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
}): { escolhidas: MidiaParaEnviar[]; motivo?: "nao_existe" | "ja_enviado" | "limite" } {
  const doAlvo = params.midias.filter((m) => (m.product_id ?? "empresa") === params.alvo && m.tipo === params.tipo);
  if (doAlvo.length === 0) return { escolhidas: [], motivo: "nao_existe" };
  const novas = doAlvo
    .map((m) => prepararEnvio(m, params.supabaseUrl))
    .filter((m) => !params.jaNaFila.some((f) => f.url === m.url))
    .filter((m) => params.pediuDeNovo || !params.historico.some((h) => h.conteudo === m.registro));
  if (novas.length === 0) return { escolhidas: [], motivo: "ja_enviado" };
  const vagas = MAX_ENVIO_POR_RESPOSTA - params.jaNaFila.length;
  if (vagas <= 0) return { escolhidas: [], motivo: "limite" };
  return { escolhidas: novas.slice(0, params.tipo === "video" ? 1 : vagas) };
}

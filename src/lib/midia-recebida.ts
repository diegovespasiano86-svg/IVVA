// Arquivos enviados pelo CLIENTE não são guardados nem exibidos (cuidado com a LGPD):
// a conversa registra só o aviso "[tipo]", seguido da legenda digitada, se houver.
export type TipoRecebido = "imagem" | "vídeo" | "áudio" | "documento" | "figurinha";

export const AVISO_LGPD = "Não é permitido visualizar este arquivo por proteção de dados (LGPD).";

export const NOME_RECEBIDO: Record<TipoRecebido, string> = {
  imagem: "Imagem",
  "vídeo": "Vídeo",
  "áudio": "Áudio",
  documento: "Documento",
  figurinha: "Figurinha",
};

export function marcaRecebida(tipo: TipoRecebido, legenda?: string) {
  const texto = legenda?.trim();
  return texto ? `[${tipo}] ${texto}` : `[${tipo}]`;
}

export function lerRecebida(conteudo: string): { tipo: TipoRecebido; legenda: string } | null {
  const r = /^\[(imagem|vídeo|áudio|documento|figurinha)\](?:\s+([\s\S]*))?$/.exec(conteudo);
  return r ? { tipo: r[1] as TipoRecebido, legenda: r[2] ?? "" } : null;
}

// Regras dos anexos da Caixa de atendimento (iguais no navegador e no servidor).
export type TipoAnexo = "foto" | "video" | "documento";
export type Anexo = { tipo: TipoAnexo; path: string; nome: string; mime: string; tamanho: number };

export const BUCKET_ANEXOS = "atendimento";
export const MAX_ANEXO = 16 * 1048576; // limite do WhatsApp para vídeo; vale para todos
export const MAX_FOTO = 5 * 1048576; // limite do WhatsApp para foto

export const DOCUMENTOS: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export const ACEITA_MIDIA = "image/*,video/mp4";
export const ACEITA_DOCUMENTO = Object.keys(DOCUMENTOS).map((e) => `.${e}`).join(",");

export const ROTULO_ANEXO: Record<TipoAnexo, string> = { foto: "[imagem]", video: "[vídeo]", documento: "[documento]" };

export const tamanhoLegivel = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// Roda no navegador: confere e ajusta o arquivo ANTES de enviar.
import { DOCUMENTOS, MAX_ANEXO, MAX_FOTO, type TipoAnexo } from "@/lib/anexos";

export type AnexoPronto = { blob: Blob; tipo: TipoAnexo; nome: string; mime: string; extensao: string };

async function foto(arquivo: File): Promise<AnexoPronto> {
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  } catch {
    throw new Error("não consegui abrir esta imagem. Use JPG, PNG ou WEBP.");
  }
  const canvas = document.createElement("canvas");
  const desenho = canvas.getContext("2d");
  if (!desenho) throw new Error("este navegador não conseguiu preparar a foto.");
  let lado = 2048;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
    canvas.width = Math.max(1, Math.round(imagem.width * escala));
    canvas.height = Math.max(1, Math.round(imagem.height * escala));
    desenho.fillStyle = "#fff";
    desenho.fillRect(0, 0, canvas.width, canvas.height);
    desenho.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    if (blob && blob.size <= MAX_FOTO) {
      imagem.close();
      return { blob, tipo: "foto", nome: arquivo.name.replace(/\.\w+$/, "") + ".jpg", mime: "image/jpeg", extensao: "jpg" };
    }
    lado = Math.round(lado * 0.75);
  }
  imagem.close();
  throw new Error("a foto é grande demais.");
}

export async function prepararAnexo(arquivo: File, comoDocumento: boolean): Promise<AnexoPronto> {
  const extensao = arquivo.name.toLowerCase().split(".").pop() ?? "";
  if (!comoDocumento && arquivo.type.startsWith("image/")) return foto(arquivo);
  if (arquivo.size > MAX_ANEXO) throw new Error("o arquivo passa de 16 MB, o limite para envio.");
  if (arquivo.size === 0) throw new Error("o arquivo está vazio.");
  if (extensao === "mp4") return { blob: arquivo, tipo: "video", nome: arquivo.name, mime: "video/mp4", extensao };
  if (arquivo.type.startsWith("video/")) throw new Error("o WhatsApp só aceita vídeo em MP4.");
  if (DOCUMENTOS[extensao]) return { blob: arquivo, tipo: "documento", nome: arquivo.name, mime: DOCUMENTOS[extensao], extensao };
  if (arquivo.type.startsWith("image/")) return foto(arquivo);
  throw new Error("formato não aceito. Envie foto, vídeo MP4, PDF, Word, Excel, PowerPoint ou texto.");
}

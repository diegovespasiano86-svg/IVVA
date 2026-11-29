// Roda só no navegador: deixa a foto leve e confere o vídeo ANTES de enviar.
import { MAX_FOTO_ORIGINAL_MB, MAX_VIDEO_MB, type TipoMidia } from "./midias";

export type ArquivoPronto = { blob: Blob; tipo: TipoMidia; extensao: "jpg" | "mp4"; mime: "image/jpeg" | "video/mp4" };

const MB = 1048576;

async function prepararFoto(arquivo: File): Promise<ArquivoPronto> {
  if (arquivo.size > MAX_FOTO_ORIGINAL_MB * MB) throw new Error(`a foto passa de ${MAX_FOTO_ORIGINAL_MB} MB.`);
  let imagem: ImageBitmap;
  try {
    imagem = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  } catch {
    throw new Error("não consegui abrir esta imagem. Use JPG, PNG ou WEBP (foto HEIC do iPhone precisa ser convertida).");
  }
  const canvas = document.createElement("canvas");
  const desenho = canvas.getContext("2d");
  if (!desenho) throw new Error("este navegador não conseguiu preparar a foto.");

  let lado = 1600;
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
    canvas.width = Math.max(1, Math.round(imagem.width * escala));
    canvas.height = Math.max(1, Math.round(imagem.height * escala));
    desenho.fillStyle = "#fff"; // fundo transparente de PNG vira branco no JPG
    desenho.fillRect(0, 0, canvas.width, canvas.height);
    desenho.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.82));
    if (blob && blob.size <= MB) {
      imagem.close();
      return { blob, tipo: "foto", extensao: "jpg", mime: "image/jpeg" };
    }
    lado = Math.round(lado * 0.75);
  }
  imagem.close();
  throw new Error("não consegui deixar a foto leve o bastante.");
}

function contem(bytes: Uint8Array, marca: string): boolean {
  const alvo = Array.from(marca, (c) => c.charCodeAt(0));
  for (let i = bytes.indexOf(alvo[0]); i !== -1; i = bytes.indexOf(alvo[0], i + 1)) {
    if (alvo.every((b, j) => bytes[i + j] === b)) return true;
  }
  return false;
}

async function prepararVideo(arquivo: File): Promise<ArquivoPronto> {
  if (arquivo.size > MAX_VIDEO_MB * MB) {
    throw new Error(`o vídeo tem ${(arquivo.size / MB).toFixed(1)} MB e o limite é ${MAX_VIDEO_MB} MB. Dica: envie para você mesmo no WhatsApp, salve e use o arquivo salvo.`);
  }
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  // O WhatsApp só aceita vídeo H.264 (marca "avc1"/"avc3"). iPhone costuma gravar em HEVC.
  if (!contem(bytes, "ftyp") || !(contem(bytes, "avc1") || contem(bytes, "avc3"))) {
    throw new Error("este vídeo não está no formato que o WhatsApp aceita (MP4 H.264). Dica: envie para você mesmo no WhatsApp, salve e use o arquivo salvo.");
  }
  return { blob: arquivo, tipo: "video", extensao: "mp4", mime: "video/mp4" };
}

export async function prepararArquivo(arquivo: File): Promise<ArquivoPronto> {
  const nome = arquivo.name.toLowerCase();
  if (arquivo.type.startsWith("video/") || /\.(mp4|mov|m4v|avi|mkv|webm|3gp)$/.test(nome)) return prepararVideo(arquivo);
  if (arquivo.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/.test(nome)) return prepararFoto(arquivo);
  throw new Error("formato não aceito. Envie foto (JPG, PNG, WEBP) ou vídeo MP4.");
}

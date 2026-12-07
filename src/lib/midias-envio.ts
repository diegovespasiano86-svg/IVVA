// Roda só no navegador: envio e remoção de fotos e vídeos, com as mensagens que ensinam o que fazer.
// Usado pelo Catálogo e pela tela Fotos e vídeos.
import { createClient } from "@/lib/supabase/client";
import { BUCKET_MIDIAS, LIMITES, MAX_TOTAL_MB, type TipoMidia } from "@/lib/midias";
import { prepararArquivo } from "@/lib/midias-arquivo";

/** Por que não cabe mais ali, e o que fazer. */
function semVaga(itemId: string | null, tipo: TipoMidia): string {
  if (tipo === "video") return `o limite é de ${LIMITES.total.video} vídeos no total e ${LIMITES.item.video} por produto. Apague um vídeo para colocar outro.`;
  if (itemId) return `este produto já tem ${LIMITES.item.foto} fotos. Apague uma para colocar outra.`;
  return `a área "Sua empresa" aceita ${LIMITES.empresa.foto} fotos (fachada, equipe e produção). Foto de produto vai em "Produtos e serviços", no próprio produto.`;
}

function mensagemDoBanco(msg: string, itemId: string | null, tipo: TipoMidia): string {
  if (msg.includes("midia_limite_item")) return semVaga(itemId, tipo);
  if (msg.includes("midia_limite_quantidade")) return `você chegou ao limite de ${LIMITES.total[tipo]} ${tipo === "foto" ? "fotos" : "vídeos"} no total. Apague um arquivo para colocar outro.`;
  if (msg.includes("midia_limite_total")) return `o espaço de ${MAX_TOTAL_MB} MB está cheio. Apague arquivos que não usa mais.`;
  if (msg.includes("midia_formato_ou_tamanho")) return "formato ou tamanho não aceito. Use foto JPG, PNG ou WEBP, ou vídeo MP4.";
  return "não consegui salvar agora. Tente de novo.";
}

/** Envia um ou mais arquivos para um destino (empresa = itemId vazio). Devolve as mensagens do que falhou. */
export async function enviarArquivos(tenantId: string, itemId: string | null, tipo: TipoMidia, lista: File[], vagas: number, vagasNoTotal: number): Promise<string[]> {
  const sb = createClient();
  const falhas: string[] = [];
  let livres = Math.max(0, Math.min(vagas, vagasNoTotal));
  const sobraram: string[] = [];
  for (const f of lista) {
    if (livres <= 0) {
      sobraram.push(f.name);
      continue;
    }
    try {
      const pronto = await prepararArquivo(f);
      if (pronto.tipo !== tipo) throw new Error(tipo === "foto" ? "aqui entram só fotos. Envie o vídeo na área de vídeos." : "aqui entram só vídeos MP4.");
      const path = `${tenantId}/${crypto.randomUUID()}.${pronto.extensao}`;
      const subida = await sb.storage.from(BUCKET_MIDIAS).upload(path, pronto.blob, { contentType: pronto.mime, cacheControl: "31536000" });
      if (subida.error) throw new Error("não consegui enviar o arquivo. Confira a internet e tente de novo.");
      const registro = await sb.from("midias").insert({ tenant_id: tenantId, product_id: itemId, tipo: pronto.tipo, path });
      if (registro.error) {
        await sb.storage.from(BUCKET_MIDIAS).remove([path]);
        throw new Error(mensagemDoBanco(registro.error.message, itemId, tipo));
      }
      livres--;
    } catch (e) {
      falhas.push(`${f.name}: ${e instanceof Error ? e.message : "falhou."}`);
    }
  }
  // Um aviso só para tudo o que não coube, em vez de repetir por arquivo.
  if (sobraram.length > 0) {
    const motivo = vagasNoTotal < vagas ? mensagemDoBanco("midia_limite_quantidade", itemId, tipo) : semVaga(itemId, tipo);
    falhas.push(`${sobraram.length === 1 ? `"${sobraram[0]}" não foi enviado` : `${sobraram.length} arquivos não foram enviados`}: ${motivo}`);
  }
  return falhas;
}

export async function apagarArquivo(a: { id: string; path: string }): Promise<boolean> {
  const sb = createClient();
  const arquivo = await sb.storage.from(BUCKET_MIDIAS).remove([a.path]);
  if (arquivo.error) return false;
  return !(await sb.from("midias").delete().eq("id", a.id)).error;
}

/** Troca uma foto já salva pela versão editada, no mesmo lugar (mesma ordem, mesmo item e legenda).
 *  A nova passa pela mesma conferência do banco; se algo falhar, a antiga volta como estava. */
export async function trocarFoto(tenantId: string, antiga: { id: string; path: string }, editada: File): Promise<string | null> {
  const sb = createClient();
  let pronto;
  try {
    pronto = await prepararArquivo(editada);
  } catch (e) {
    return e instanceof Error ? e.message : "não consegui preparar a foto.";
  }
  const { data: linha, error: erroLer } = await sb.from("midias").select("id, tenant_id, product_id, tipo, path, legenda, created_at").eq("id", antiga.id).single();
  if (erroLer || !linha) return "não achei esta foto. Atualize a página e tente de novo.";
  const path = `${tenantId}/${crypto.randomUUID()}.${pronto.extensao}`;
  const subida = await sb.storage.from(BUCKET_MIDIAS).upload(path, pronto.blob, { contentType: pronto.mime, cacheControl: "31536000" });
  if (subida.error) return "não consegui enviar a foto editada. Confira a internet e tente de novo.";
  // Tira a linha antiga primeiro para o limite de fotos do item não barrar a troca.
  if ((await sb.from("midias").delete().eq("id", linha.id)).error) {
    await sb.storage.from(BUCKET_MIDIAS).remove([path]);
    return "não consegui trocar a foto agora. Tente de novo.";
  }
  const nova = await sb.from("midias").insert({ tenant_id: linha.tenant_id, product_id: linha.product_id, tipo: "foto", path, legenda: linha.legenda, created_at: linha.created_at });
  if (nova.error) {
    await sb.from("midias").insert({ id: linha.id, tenant_id: linha.tenant_id, product_id: linha.product_id, tipo: linha.tipo, path: linha.path, legenda: linha.legenda, created_at: linha.created_at });
    await sb.storage.from(BUCKET_MIDIAS).remove([path]);
    return mensagemDoBanco(nova.error.message, linha.product_id, "foto");
  }
  await sb.storage.from(BUCKET_MIDIAS).remove([linha.path]);
  return null;
}

/** A capa é a primeira foto do item: aparece no Catálogo e é a primeira que o robô envia. */
export async function definirCapa(id: string): Promise<boolean> {
  const { data, error } = await createClient().rpc("midia_definir_capa", { p_id: id });
  return !error && data === true;
}

/** Baixa a foto salva para abrir no editor. */
export async function baixarFoto(path: string): Promise<Blob | null> {
  const { data } = await createClient().storage.from(BUCKET_MIDIAS).download(path);
  return data ?? null;
}

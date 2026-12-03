"use server";

import { sessaoDono } from "@/lib/dono";
import { escreverComIA, type RespostaIA } from "@/lib/ia-texto";

export async function escreverArtigo(assunto: string): Promise<RespostaIA> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador usa este recurso." };
  if (!assunto.trim()) return { erro: "Diga a dúvida que o artigo deve responder." };
  const { data: itens } = await s.supabase.from("products").select("nome, descricao, preco").eq("ativo", true).neq("tipo", "insumo").limit(40);
  return escreverComIA(
    s.supabase,
    "artigo",
    "Escreva um rascunho de artigo de blog curto (cerca de 250 palavras) em português do Brasil para um pequeno negócio: título na primeira linha, parágrafos curtos e, no fim, um convite para chamar no WhatsApp. Sem markdown. Use somente informações do catálogo informado; não invente preços, prazos, números nem promessas de resultado ou de saúde.",
    JSON.stringify({ negocio: s.negocio, duvida: assunto.slice(0, 300), catalogo: itens }),
    900,
  );
}

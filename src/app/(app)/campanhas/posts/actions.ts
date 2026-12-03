"use server";

import { revalidatePath } from "next/cache";
import { sessaoDono } from "@/lib/dono";
import { escreverComIA, type RespostaIA } from "@/lib/ia-texto";

export type Post = { id?: string; data: string; rede: string; titulo: string; texto: string; situacao: string };

const REDES = ["instagram", "facebook", "tiktok", "status", "outro"];
const SITUACOES = ["ideia", "pronto", "publicado"];

export async function salvarPost(p: Post): Promise<{ erro?: string }> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador mexe no calendário." };
  const titulo = p.titulo.trim().slice(0, 160);
  if (!titulo || !/^\d{4}-\d{2}-\d{2}$/.test(p.data) || !REDES.includes(p.rede) || !SITUACOES.includes(p.situacao)) return { erro: "Informe o assunto e a data." };
  const linha = { data: p.data, rede: p.rede, titulo, texto: p.texto.trim().slice(0, 3000) || null, situacao: p.situacao };
  const { error } = p.id ? await s.supabase.from("posts_calendario").update(linha).eq("id", p.id) : await s.supabase.from("posts_calendario").insert(linha);
  if (error) {
    console.error("[posts] salvar", error.message);
    return { erro: "Não consegui salvar agora." };
  }
  revalidatePath("/campanhas/posts");
  revalidatePath("/campanhas/site");
  return {};
}

export async function apagarPost(id: string) {
  const s = await sessaoDono();
  if (!s || !id) return;
  await s.supabase.from("posts_calendario").delete().eq("id", id);
  revalidatePath("/campanhas/posts");
}

export async function escreverPost(assunto: string, rede: string): Promise<RespostaIA> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador usa este recurso." };
  if (!assunto.trim()) return { erro: "Diga o assunto do post." };
  const { data: itens } = await s.supabase.from("products").select("nome, preco, promocao").eq("ativo", true).neq("tipo", "insumo").limit(40);
  return escreverComIA(
    s.supabase,
    "post",
    "Escreva a legenda de um post de rede social para um pequeno negócio, em português do Brasil: até 5 linhas curtas, um convite para chamar no WhatsApp e até 4 hashtags. Sem markdown. Use somente itens e preços do catálogo informado; nunca invente preço, desconto ou prazo.",
    JSON.stringify({ negocio: s.negocio, rede, assunto: assunto.slice(0, 300), catalogo: itens }),
    500,
  );
}

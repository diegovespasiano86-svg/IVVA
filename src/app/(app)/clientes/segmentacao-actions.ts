"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CORES_ETIQUETA } from "@/lib/clientes";

// Etiquetas, listas e atribuição de conversa. O negócio vem sempre da sessão,
// e o banco (RLS + chaves compostas) recusa qualquer id de outro negócio.

type Sb = Awaited<ReturnType<typeof createClient>>;

async function sessao(): Promise<{ supabase: Sb; userId: string } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? { supabase, userId: user.id } : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ehUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Telas que mostram etiquetas e listas ao lado do cliente. */
function atualizarTelas() {
  revalidatePath("/clientes", "layout");
  revalidatePath("/crm");
  revalidatePath("/conversas", "layout");
}

function mensagemDeErro(code: string | undefined, padrao: string) {
  if (code === "23505") return "Já existe um item com esse nome.";
  if (code === "23503") return "Esse item não pertence ao seu negócio.";
  return padrao;
}

export type Retorno = { erro: string | null };

// ---------- etiquetas ----------
export async function criarEtiqueta(_: Retorno | undefined, fd: FormData): Promise<Retorno> {
  const s = await sessao();
  if (!s) return { erro: "Sessão expirada. Entre de novo." };
  const nome = String(fd.get("nome") ?? "").trim().slice(0, 40);
  const cor = String(fd.get("cor") ?? "cinza");
  if (!nome) return { erro: "Dê um nome para a etiqueta." };
  if (!(CORES_ETIQUETA as readonly string[]).includes(cor)) return { erro: "Cor inválida." };
  const { error } = await s.supabase.from("labels").insert({ nome, cor });
  if (error) return { erro: mensagemDeErro(error.code, "Não foi possível criar a etiqueta.") };
  revalidatePath("/clientes/etiquetas");
  revalidatePath("/clientes");
  return { erro: null };
}

export async function excluirEtiqueta(fd: FormData) {
  const s = await sessao();
  const id = fd.get("id");
  if (!s || !ehUuid(id)) return;
  await s.supabase.from("labels").delete().eq("id", id);
  revalidatePath("/clientes/etiquetas");
  revalidatePath("/clientes");
}

export async function alternarEtiqueta(contactId: string, labelId: string, ativo: boolean): Promise<Retorno> {
  const s = await sessao();
  if (!s || !ehUuid(contactId) || !ehUuid(labelId)) return { erro: "Pedido inválido." };
  const { error } = ativo
    ? await s.supabase.from("contact_labels").upsert({ contact_id: contactId, label_id: labelId }, { onConflict: "contact_id,label_id", ignoreDuplicates: true })
    : await s.supabase.from("contact_labels").delete().eq("contact_id", contactId).eq("label_id", labelId);
  if (error) return { erro: mensagemDeErro(error.code, "Não foi possível atualizar a etiqueta.") };
  atualizarTelas();
  return { erro: null };
}

// ---------- listas ----------
export async function criarLista(_: Retorno | undefined, fd: FormData): Promise<Retorno> {
  const s = await sessao();
  if (!s) return { erro: "Sessão expirada. Entre de novo." };
  const nome = String(fd.get("nome") ?? "").trim().slice(0, 80);
  const descricao = String(fd.get("descricao") ?? "").trim().slice(0, 500) || null;
  if (!nome) return { erro: "Dê um nome para a lista." };
  const { error } = await s.supabase.from("contact_lists").insert({ nome, descricao });
  if (error) return { erro: mensagemDeErro(error.code, "Não foi possível criar a lista.") };
  revalidatePath("/clientes/listas");
  return { erro: null };
}

export async function excluirLista(fd: FormData) {
  const s = await sessao();
  const id = fd.get("id");
  if (!s || !ehUuid(id)) return;
  await s.supabase.from("contact_lists").delete().eq("id", id);
  revalidatePath("/clientes/listas");
}

export async function alternarLista(contactId: string, listId: string, ativo: boolean): Promise<Retorno> {
  const s = await sessao();
  if (!s || !ehUuid(contactId) || !ehUuid(listId)) return { erro: "Pedido inválido." };
  const { error } = ativo
    ? await s.supabase.from("contact_list_members").upsert({ list_id: listId, contact_id: contactId }, { onConflict: "list_id,contact_id", ignoreDuplicates: true })
    : await s.supabase.from("contact_list_members").delete().eq("list_id", listId).eq("contact_id", contactId);
  if (error) return { erro: mensagemDeErro(error.code, "Não foi possível atualizar a lista.") };
  atualizarTelas();
  return { erro: null };
}

/** Coloca ou tira, de vários clientes de uma vez, uma etiqueta ou uma lista (até 1.000). */
export async function marcarVarios(ids: string[], tipo: "etiqueta" | "lista", alvoId: string, ativo: boolean): Promise<Retorno & { total?: number }> {
  const s = await sessao();
  if (!s) return { erro: "Sessão expirada. Entre de novo." };
  const validos = (Array.isArray(ids) ? ids : []).filter(ehUuid).slice(0, 1000);
  if (validos.length === 0 || !ehUuid(alvoId)) return { erro: "Escolha os clientes e o destino." };
  const tabela = tipo === "etiqueta" ? "contact_labels" : "contact_list_members";
  const coluna = tipo === "etiqueta" ? "label_id" : "list_id";
  const chave = tipo === "etiqueta" ? "contact_id,label_id" : "list_id,contact_id";

  let total = 0;
  for (let i = 0; i < validos.length; i += 200) {
    const bloco = validos.slice(i, i + 200);
    const { data, error } = ativo
      ? await s.supabase
          .from(tabela)
          .upsert(bloco.map((contact_id) => ({ contact_id, [coluna]: alvoId })), { onConflict: chave, ignoreDuplicates: true })
          .select("contact_id")
      : await s.supabase.from(tabela).delete().eq(coluna, alvoId).in("contact_id", bloco).select("contact_id");
    if (error) return { erro: mensagemDeErro(error.code, "Não foi possível atualizar os clientes."), total };
    total += data?.length ?? 0;
  }
  atualizarTelas();
  return { erro: null, total };
}

// ---------- atribuição de conversa ----------
export async function atribuirConversa(fd: FormData) {
  const s = await sessao();
  const conversationId = fd.get("conversation_id");
  const userId = String(fd.get("user_id") ?? "");
  if (!s || !ehUuid(conversationId)) return;
  if (userId !== "" && !ehUuid(userId)) return;
  // A chave composta do banco garante que o usuário é do mesmo negócio.
  await s.supabase.from("conversations").update({ assigned_user_id: userId === "" ? null : userId }).eq("id", conversationId);
  revalidatePath(`/conversas/${conversationId}`);
  revalidatePath("/conversas");
}

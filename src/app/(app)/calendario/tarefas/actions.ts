"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

async function sessao() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("nome, tenant_id").eq("id", user.id).maybeSingle();
  return perfil ? { supabase, userId: user.id, nome: perfil.nome as string, tenantId: perfil.tenant_id as string } : null;
}

export async function criarAviso(formData: FormData) {
  const texto = String(formData.get("texto") ?? "").trim().slice(0, 600);
  const s = await sessao();
  if (!s || !texto) return;
  const { error } = await s.supabase.from("equipe_avisos").insert({ texto, autor_nome: s.nome });
  if (error) console.error("[avisos] criar", error.message);
  revalidatePath("/calendario/tarefas");
}

export async function entendiAviso(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const s = await sessao();
  if (!s || !id) return;
  const { error } = await s.supabase.from("equipe_avisos_ok").insert({ aviso_id: id, nome: s.nome });
  if (error && error.code !== "23505") console.error("[avisos] entendi", error.message);
  revalidatePath("/calendario/tarefas");
}

export async function apagarAviso(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const s = await sessao();
  if (!s || !id) return;
  await s.supabase.from("equipe_avisos").delete().eq("id", id);
  revalidatePath("/calendario/tarefas");
}

export async function concluirTarefa(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const s = await sessao();
  if (!s || !id) return;
  await s.supabase.from("crm_tarefas").update({ status: "concluida", concluida_em: new Date().toISOString() }).eq("id", id);
  revalidatePath("/calendario/tarefas");
}

export async function novaTarefa(formData: FormData) {
  const contactId = String(formData.get("contact_id") ?? "");
  const titulo = String(formData.get("titulo") ?? "").trim().slice(0, 200);
  const data = String(formData.get("data") ?? "");
  const tipo = formData.get("tipo") === "lembrete" ? "lembrete" : "tarefa";
  const s = await sessao();
  if (!s || !contactId || !titulo || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return;
  const { error } = await s.supabase.from("crm_tarefas").insert({ tenant_id: s.tenantId, contact_id: contactId, criado_por: s.userId, tipo, titulo, data, status: "pendente" });
  if (error) console.error("[tarefas] criar", error.message);
  revalidatePath("/calendario/tarefas");
}

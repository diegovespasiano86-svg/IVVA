"use server";

import { revalidatePath } from "next/cache";
import { sessaoDono } from "@/lib/dono";

const ehUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** Divide entre a equipe quem ainda não tem responsável. Quem já tem não muda. */
export async function distribuirEmRodizio(): Promise<{ ok: boolean; texto: string }> {
  const s = await sessaoDono();
  if (!s) return { ok: false, texto: "Só o administrador distribui clientes." };
  const [{ data: equipe }, { data: semDono }] = await Promise.all([
    s.supabase.from("professionals").select("id").order("nome"),
    s.supabase.from("contacts").select("id").is("professional_id", null).order("created_at").limit(1000),
  ]);
  if ((equipe ?? []).length < 2) return { ok: false, texto: "Cadastre pelo menos duas pessoas na equipe para dividir." };
  if (!semDono?.length) return { ok: true, texto: "Todos já têm responsável." };
  let feitos = 0;
  for (const [n, p] of equipe!.entries()) {
    const ids = semDono.filter((_, i) => i % equipe!.length === n).map((c) => c.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await s.supabase.from("contacts").update({ professional_id: p.id }).in("id", ids.slice(i, i + 100)).is("professional_id", null);
      if (error) return { ok: false, texto: `Parei no meio: ${feitos} distribuído(s). Tente de novo.` };
      feitos += ids.slice(i, i + 100).length;
    }
  }
  revalidatePath("/clientes");
  return { ok: true, texto: `${feitos} cliente(s) divididos entre ${equipe!.length} pessoas.` };
}

/** Coloca a etiqueta em quem escreveu a palavra nas mensagens dos últimos 90 dias. */
export async function etiquetarPorPalavra(palavra: string, labelId: string): Promise<{ ok: boolean; texto: string }> {
  const s = await sessaoDono();
  if (!s) return { ok: false, texto: "Só o administrador aplica etiquetas em massa." };
  const termo = palavra.trim().slice(0, 40);
  if (termo.length < 3 || !ehUuid(labelId)) return { ok: false, texto: "Escreva uma palavra com 3 letras ou mais e escolha a etiqueta." };
  const desde = new Date(Date.now() - 90 * 86400000).toISOString();
  const { data, error } = await s.supabase
    .from("messages")
    .select("conversations!inner(contact_id)")
    .eq("remetente", "contato")
    .gte("created_at", desde)
    .ilike("conteudo", `%${termo.replace(/[\\%_]/g, "\\$&")}%`)
    .limit(2000);
  if (error) {
    console.error("[etiquetar-palavra]", error.message);
    return { ok: false, texto: "Não consegui procurar agora." };
  }
  const ids = [...new Set((data ?? []).map((m) => (m.conversations as unknown as { contact_id: string | null }).contact_id).filter((v): v is string => !!v))];
  if (!ids.length) return { ok: true, texto: `Ninguém escreveu “${termo}” nos últimos 90 dias.` };
  const { error: falha } = await s.supabase.from("contact_labels").upsert(ids.map((contact_id) => ({ contact_id, label_id: labelId })), { onConflict: "contact_id,label_id", ignoreDuplicates: true });
  if (falha) {
    console.error("[etiquetar-palavra]", falha.message);
    return { ok: false, texto: "Não consegui aplicar a etiqueta." };
  }
  revalidatePath("/clientes");
  return { ok: true, texto: `Etiqueta aplicada em ${ids.length} cliente(s).` };
}

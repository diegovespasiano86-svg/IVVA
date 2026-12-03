"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { sendWhatsAppText } from "@/lib/whatsapp";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Sb = Awaited<ReturnType<typeof createClient>>;

/** Manda um texto pelo WhatsApp do negócio. O telefone vem do banco (RLS), nunca do navegador. */
async function enviarAoContato(supabase: Sb, telefone: string, texto: string): Promise<boolean> {
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!secret) return false;
  const { data: contas } = await supabase.rpc("whatsapp_conta_atual_srv", { p_secret: secret });
  const conta = contas?.[0];
  if (!conta) return false;
  try {
    await sendWhatsAppText({ phoneNumberId: conta.phone_number_id, token: conta.access_token }, telefone, texto);
    return true;
  } catch (err) {
    // Fora da janela de 24 h a Meta recusa texto livre: o horário continua valendo, só não avisamos.
    console.error("[agenda] aviso pelo WhatsApp não saiu", err instanceof Error ? err.message : err);
    return false;
  }
}

const FUSO = "America/Sao_Paulo";
const dataHora = (iso: string) =>
  `${new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "long", day: "2-digit", month: "2-digit" })} às ${new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}`;

/** A equipe confirma o horário com o cliente: marca como confirmado e tenta avisar pelo WhatsApp. */
export async function confirmarHorario(id: string): Promise<{ ok: boolean; texto: string }> {
  if (!UUID.test(id)) return { ok: false, texto: "Pedido inválido." };
  const supabase = await createClient();
  const { data: ag } = await supabase.from("appointments").select("id, status, data_hora, servico, contacts(nome, telefone)").eq("id", id).maybeSingle();
  if (!ag || ag.status !== "agendado") return { ok: false, texto: "Esse horário não está mais marcado." };
  const { error } = await supabase.from("appointments").update({ confirmado_em: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, texto: "Não consegui confirmar agora. Tente de novo." };
  const c = ag.contacts as unknown as { nome: string; telefone: string } | null;
  const primeiro = (c?.nome ?? "").trim().split(/\s+/)[0];
  const avisou = c?.telefone
    ? await enviarAoContato(supabase, c.telefone, `Oi${primeiro ? " " + primeiro : ""}! Seu horário${ag.servico ? ` de ${ag.servico}` : ""} está confirmado: ${dataHora(ag.data_hora)}. Até lá! 😊`)
    : false;
  revalidatePath("/pedidos");
  revalidatePath("/calendario");
  return { ok: true, texto: avisoConfirmacao(avisou) };
}
function avisoConfirmacao(avisou: boolean) {
  return avisou ? "Confirmado e o cliente foi avisado no WhatsApp." : "Confirmado. O aviso pelo WhatsApp não saiu (o cliente não fala com você há mais de 24 h): avise quando ele mandar mensagem.";
}

/** Coloca um cliente na lista de espera, com a preferência de horário. */
export async function entrarNaEspera(dados: { contactId: string; professionalId: string | null; preferencia: string }): Promise<{ ok: boolean; texto: string }> {
  if (!UUID.test(dados.contactId) || (dados.professionalId && !UUID.test(dados.professionalId))) return { ok: false, texto: "Escolha o cliente." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("tenant_id").eq("id", user?.id ?? "").maybeSingle();
  if (!perfil?.tenant_id) return { ok: false, texto: "Sessão expirada, entre de novo." };
  const { error } = await supabase.from("waitlist").insert({
    tenant_id: perfil.tenant_id,
    contact_id: dados.contactId,
    professional_id: dados.professionalId || null,
    preferencia_horario: dados.preferencia.trim().slice(0, 160) || null,
    status: "aguardando",
  });
  if (error) {
    console.error("[espera] entrar", error.message);
    return { ok: false, texto: "Não consegui colocar na lista agora." };
  }
  revalidatePath("/calendario");
  return { ok: true, texto: "Cliente na lista de espera." };
}

/** Tira da lista (fica guardado como expirado). */
export async function sairDaEspera(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  await supabase.from("waitlist").update({ status: "expirado" }).eq("id", id);
  revalidatePath("/calendario");
}

/** Avisa agora um cliente da lista de que abriu vaga. */
export async function avisarDaEspera(id: string): Promise<{ ok: boolean; texto: string }> {
  if (!UUID.test(id)) return { ok: false, texto: "Pedido inválido." };
  const supabase = await createClient();
  const { data: w } = await supabase.from("waitlist").select("id, status, preferencia_horario, contacts(nome, telefone), professionals(nome)").eq("id", id).maybeSingle();
  if (!w) return { ok: false, texto: "Não encontrei na lista." };
  const c = w.contacts as unknown as { nome: string; telefone: string } | null;
  if (!c?.telefone) return { ok: false, texto: "Esse cliente não tem WhatsApp cadastrado." };
  const primeiro = c.nome.trim().split(/\s+/)[0];
  const prof = (w.professionals as unknown as { nome: string } | null)?.nome;
  const avisou = await enviarAoContato(supabase, c.telefone, `Oi${primeiro ? " " + primeiro : ""}! Abriu uma vaga${prof ? ` com ${prof}` : ""}${w.preferencia_horario ? ` (${w.preferencia_horario})` : ""}. Quer que eu deixe marcado? É só responder aqui.`);
  if (!avisou) return { ok: false, texto: "Não deu para avisar pelo WhatsApp: o cliente não fala com você há mais de 24 h. Ligue ou espere ele mandar mensagem." };
  await supabase.from("waitlist").update({ status: "avisado", avisado_em: new Date().toISOString() }).eq("id", id);
  revalidatePath("/calendario");
  return { ok: true, texto: "Cliente avisado no WhatsApp." };
}

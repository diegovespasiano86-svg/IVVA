"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { enviarAoContato } from "@/lib/aviso-contato";
import { sincronizarGoogleAgenda } from "@/lib/google-agenda";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const FUSO = "America/Sao_Paulo";
const TIPOS = ["ferias", "recesso", "folga", "curso", "outro"] as const;

export type DadosBloqueio = {
  /** id do profissional ou "todos" (negócio inteiro) */
  quem: string;
  tipo: (typeof TIPOS)[number];
  diaInicio: string;
  diaFim: string;
  diaInteiro: boolean;
  horaInicio: string;
  horaFim: string;
  motivoInterno: string;
  informarMotivo: boolean;
  mensagemCliente: string;
};

export type Conflito = { id: string; cliente: string; telefone: string | null; quando: string; servico: string | null; profissional: string };
export type AcaoConflitos = "manter" | "avisar" | "cancelar";

const fmtDia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" });
const fmtQuando = (iso: string) =>
  `${new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "long", day: "2-digit", month: "2-digit" })} às ${new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}`;

/** Converte o que veio do formulário no intervalo real (fuso de Brasília). Devolve o erro em português, ou o intervalo. */
function intervalo(d: DadosBloqueio): { erro: string } | { inicio: Date; fim: Date } {
  if (!DIA.test(d.diaInicio) || !DIA.test(d.diaFim)) return { erro: "Escolha a data de início e a de fim." };
  let inicio: Date;
  let fim: Date;
  if (d.diaInteiro) {
    inicio = new Date(`${d.diaInicio}T00:00:00-03:00`);
    fim = new Date(new Date(`${d.diaFim}T00:00:00-03:00`).getTime() + 24 * 60 * 60 * 1000); // exclusivo: 0h do dia seguinte
  } else {
    if (!HORA.test(d.horaInicio) || !HORA.test(d.horaFim)) return { erro: "Escolha a hora de início e a de fim." };
    inicio = new Date(`${d.diaInicio}T${d.horaInicio}:00-03:00`);
    fim = new Date(`${d.diaFim}T${d.horaFim}:00-03:00`);
  }
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) return { erro: "Data inválida." };
  if (fim.getTime() <= inicio.getTime()) return { erro: "O fim tem de ser depois do início." };
  if (fim.getTime() <= Date.now()) return { erro: "Esse período já passou." };
  if (fim.getTime() - inicio.getTime() > 400 * 24 * 60 * 60 * 1000) return { erro: "O período não pode passar de 1 ano." };
  return { inicio, fim };
}

async function quemSou() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes, professional_id").eq("id", user.id).maybeSingle();
  if (!perfil) return null;
  return { supabase, user, perfil };
}

/** Dono mexe em tudo; quem tem acesso à equipe mexe em qualquer profissional; profissional só no próprio. */
function podeBloquear(perfil: { role: string | null; permissoes: unknown; professional_id: string | null }, quem: string | null): boolean {
  if (perfil.role === "dono") return true;
  if (quem === null) return false; // negócio todo: só o dono
  return pode(perfil, "equipe") || perfil.professional_id === quem;
}

async function buscarConflitos(supabase: Awaited<ReturnType<typeof createClient>>, quem: string | null, inicio: Date, fim: Date): Promise<Conflito[]> {
  let q = supabase
    .from("appointments")
    .select("id, data_hora, duracao_minutos, servico, status, professional_id, contacts(nome, telefone), professionals(nome)")
    .not("status", "in", "(cancelado,concluido,faltou,no_show)")
    .gte("data_hora", new Date(inicio.getTime() - 24 * 60 * 60 * 1000).toISOString())
    .lt("data_hora", fim.toISOString())
    .order("data_hora");
  if (quem) q = q.eq("professional_id", quem);
  const { data } = await q;
  return (data ?? [])
    .filter((a) => {
      const ini = new Date(a.data_hora).getTime();
      return ini < fim.getTime() && ini + (a.duracao_minutos ?? 30) * 60 * 1000 > inicio.getTime();
    })
    .map((a) => ({
      id: a.id,
      cliente: (a.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente",
      telefone: (a.contacts as unknown as { telefone: string | null } | null)?.telefone ?? null,
      quando: a.data_hora,
      servico: a.servico,
      profissional: (a.professionals as unknown as { nome: string } | null)?.nome ?? "—",
    }));
}

/** Passo 1 do formulário: confere o período e mostra quem já está agendado dentro dele. */
export async function conferirBloqueio(d: DadosBloqueio): Promise<{ erro: string | null; conflitos: Conflito[] }> {
  const eu = await quemSou();
  if (!eu) return { erro: "Sua sessão expirou. Entre de novo.", conflitos: [] };
  const quem = d.quem === "todos" ? null : d.quem;
  if (quem !== null && !UUID.test(quem)) return { erro: "Escolha quem vai ficar ausente.", conflitos: [] };
  if (!podeBloquear(eu.perfil, quem)) return { erro: quem === null ? "Só o administrador bloqueia o negócio todo." : "Você só pode bloquear a sua própria agenda.", conflitos: [] };
  const t = intervalo(d);
  if ("erro" in t) return { erro: t.erro, conflitos: [] };
  return { erro: null, conflitos: await buscarConflitos(eu.supabase, quem, t.inicio, t.fim) };
}

/** Passo 2: grava o bloqueio e, se havia gente agendada, faz o que o dono escolheu (manter, avisar ou cancelar e avisar). */
export async function salvarBloqueio(d: DadosBloqueio, acao: AcaoConflitos): Promise<{ erro: string | null; texto?: string }> {
  const eu = await quemSou();
  if (!eu) return { erro: "Sua sessão expirou. Entre de novo." };
  const { supabase, user, perfil } = eu;
  const quem = d.quem === "todos" ? null : d.quem;
  if (quem !== null && !UUID.test(quem)) return { erro: "Escolha quem vai ficar ausente." };
  if (!podeBloquear(perfil, quem)) return { erro: quem === null ? "Só o administrador bloqueia o negócio todo." : "Você só pode bloquear a sua própria agenda." };
  if (!TIPOS.includes(d.tipo)) return { erro: "Escolha o tipo de ausência." };
  const t = intervalo(d);
  if ("erro" in t) return { erro: t.erro };

  let nomeProf: string | null = null;
  if (quem) {
    const { data: p } = await supabase.from("professionals").select("nome").eq("id", quem).maybeSingle();
    if (!p) return { erro: "Não encontrei esse profissional." };
    nomeProf = p.nome;
  }

  const informar = Boolean(d.informarMotivo) && d.mensagemCliente.trim().length > 0;
  const { error } = await supabase.from("agenda_bloqueios").insert({
    tenant_id: perfil.tenant_id,
    professional_id: quem,
    tipo: d.tipo,
    inicio: t.inicio.toISOString(),
    fim: t.fim.toISOString(),
    dia_inteiro: d.diaInteiro,
    motivo_interno: d.motivoInterno.trim().slice(0, 300) || null,
    informar_motivo: informar,
    mensagem_cliente: informar ? d.mensagemCliente.trim().slice(0, 200) : null,
    criado_por: user.id,
  });
  if (error) {
    console.error("[bloqueio] salvar", error.message);
    return { erro: "Não consegui salvar o bloqueio agora. Tente de novo." };
  }

  let texto = "Período bloqueado. O robô e o link de agendamento já não oferecem esses horários.";
  if (acao !== "manter") {
    const conflitos = await buscarConflitos(supabase, quem, t.inicio, t.fim);
    const periodo = d.diaInteiro
      ? d.diaInicio === d.diaFim
        ? `em ${fmtDia(t.inicio.toISOString())}`
        : `de ${fmtDia(t.inicio.toISOString())} a ${fmtDia(new Date(t.fim.getTime() - 1000).toISOString())}`
      : `em ${fmtDia(t.inicio.toISOString())}`;
    const quemTexto = nomeProf ? `${nomeProf} não estará disponível` : "Não vamos atender";
    const porque = informar ? ` (${d.mensagemCliente.trim()})` : "";
    let avisados = 0;
    let semAviso = 0;
    for (const c of conflitos) {
      if (acao === "cancelar") await supabase.from("appointments").update({ status: "cancelado" }).eq("id", c.id);
      if (!c.telefone) {
        semAviso++;
        continue;
      }
      const primeiro = c.cliente.trim().split(/\s+/)[0];
      const msg =
        acao === "cancelar"
          ? `Oi ${primeiro}! ${quemTexto} ${periodo}${porque}, então precisei cancelar seu horário${c.servico ? ` de ${c.servico}` : ""} (${fmtQuando(c.quando)}). Quer que eu encontre um novo horário? É só responder aqui 😊`
          : `Oi ${primeiro}! ${quemTexto} ${periodo}${porque}. Seu horário${c.servico ? ` de ${c.servico}` : ""} (${fmtQuando(c.quando)}) cai nesse período. Quer que eu encontre um novo horário? É só responder aqui 😊`;
      if (await enviarAoContato(supabase, c.telefone, msg)) avisados++;
      else semAviso++;
    }
    if (acao === "cancelar" && conflitos.length > 0) await sincronizarGoogleAgenda(perfil.tenant_id);
    if (conflitos.length > 0) {
      texto = `Período bloqueado. ${conflitos.length} horário(s) ${acao === "cancelar" ? "cancelado(s)" : "a remarcar"}: ${avisados} cliente(s) avisado(s) no WhatsApp${semAviso > 0 ? `; ${semAviso} não deu para avisar (sem telefone ou mais de 24 h sem conversa): avise por ligação ou quando falarem com você` : ""}.`;
    }
  }

  revalidatePath("/calendario");
  revalidatePath("/dashboard");
  return { erro: null, texto };
}

export async function removerBloqueio(id: string): Promise<{ erro: string | null }> {
  if (!UUID.test(id)) return { erro: "Pedido inválido." };
  const eu = await quemSou();
  if (!eu) return { erro: "Sua sessão expirou. Entre de novo." };
  const { data: b } = await eu.supabase.from("agenda_bloqueios").select("id, professional_id").eq("id", id).maybeSingle();
  if (!b) return { erro: "Não encontrei esse bloqueio." };
  if (!podeBloquear(eu.perfil, b.professional_id)) return { erro: "Você não pode mexer nesse bloqueio." };
  const { error } = await eu.supabase.from("agenda_bloqueios").delete().eq("id", id);
  if (error) return { erro: "Não consegui remover agora. Tente de novo." };
  revalidatePath("/calendario");
  return { erro: null };
}

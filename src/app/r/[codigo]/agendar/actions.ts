"use server";

import { createClient } from "@supabase/supabase-js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODIGO = /^[a-z0-9-]{3,64}$/i;

function servidor() {
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!secret || !url || !anon) return null;
  return { secret, supabase: createClient(url, anon) };
}

export type Contexto = {
  tenant_id: string;
  negocio: string;
  ocultar_profissional: boolean;
  servicos: { id: string; nome: string; preco: number; duracao: number }[];
  profissionais: { id: string; nome: string }[];
};

/** Dados do negócio para a página pública (só se o link público estiver ligado). */
export async function contextoAgenda(codigo: string): Promise<Contexto | null> {
  const s = servidor();
  if (!s || !CODIGO.test(codigo)) return null;
  const { data, error } = await s.supabase.rpc("agenda_publica_contexto", { p_secret: s.secret, p_codigo: codigo });
  if (error) {
    console.error("[agenda-publica] contexto", error.message);
    return null;
  }
  return (data as Contexto | null) ?? null;
}

export type Horario = { professional_id: string; professional_nome: string; data_hora: string };

/** Próximos horários livres, pelas mesmas regras do robô (expediente, antecedência, Google Agenda). */
export async function horariosLivres(codigo: string, servicoId: string, profissionalId: string | null, aPartirDe: string): Promise<{ horarios: Horario[]; erro?: string }> {
  const s = servidor();
  if (!s) return { horarios: [], erro: "Agendamento indisponível agora." };
  const ctx = await contextoAgenda(codigo);
  if (!ctx) return { horarios: [], erro: "Este link de agendamento está desligado." };
  const serv = ctx.servicos.find((x) => x.id === servicoId);
  if (!serv) return { horarios: [], erro: "Escolha um serviço." };
  const prof = profissionalId && UUID.test(profissionalId) && ctx.profissionais.some((p) => p.id === profissionalId) ? profissionalId : null;
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(aPartirDe) ? `${aPartirDe}T00:00:00-03:00` : null;
  const { data, error } = await s.supabase.rpc("ia_consultar_disponibilidade", {
    p_secret: s.secret,
    p_tenant_id: ctx.tenant_id,
    p_duracao_minutos: serv.duracao,
    p_professional_id: prof,
    p_a_partir_de: inicio,
  });
  if (error) {
    console.error("[agenda-publica] horarios", error.message);
    return { horarios: [], erro: "Não consegui buscar os horários. Tente de novo." };
  }
  return { horarios: ((data as { slots?: Horario[] } | null)?.slots ?? []).slice(0, 8) };
}

const ERROS: Record<string, string> = {
  link_desligado: "Este link de agendamento está desligado.",
  servico_invalido: "Escolha um serviço.",
  nome_invalido: "Escreva o seu nome.",
  telefone_invalido: "Confira o WhatsApp com DDD. Ex.: 11 91234-5678.",
  limite: "Muitos agendamentos agora. Tente de novo em alguns minutos ou chame no WhatsApp.",
  limite_cliente: "Você já fez agendamentos hoje por este link. Para mais, chame no WhatsApp.",
  horario_ocupado: "Esse horário acabou de ser ocupado. Escolha outro.",
  horario_no_passado: "Esse horário já passou. Escolha outro.",
  antecedencia_minima: "Esse horário está muito em cima. Escolha um mais para frente.",
  fora_do_horario: "Esse horário está fora do atendimento. Escolha outro.",
};

/** Marca o horário. O cliente entra no CRM (ou é reconhecido pelo telefone). */
export async function marcarHorario(dados: { codigo: string; servicoId: string; profissionalId: string; dataHora: string; nome: string; telefone: string }): Promise<{ ok?: boolean; erro?: string }> {
  const s = servidor();
  if (!s || !CODIGO.test(dados.codigo) || !UUID.test(dados.servicoId) || !UUID.test(dados.profissionalId)) return { erro: "Pedido inválido." };
  const quando = new Date(dados.dataHora);
  if (Number.isNaN(quando.getTime())) return { erro: "Escolha um horário." };
  const { data, error } = await s.supabase.rpc("agenda_publica_marcar", {
    p_secret: s.secret,
    p_codigo: dados.codigo,
    p_nome: dados.nome.slice(0, 120),
    p_telefone: dados.telefone.slice(0, 30),
    p_servico_id: dados.servicoId,
    p_professional_id: dados.profissionalId,
    p_data_hora: quando.toISOString(),
  });
  if (error) {
    console.error("[agenda-publica] marcar", error.message);
    return { erro: "Não consegui marcar agora. Tente de novo." };
  }
  const r = data as { ok?: boolean; erro?: string } | null;
  if (r?.ok) return { ok: true };
  return { erro: ERROS[r?.erro ?? ""] ?? "Esse horário não está mais disponível. Escolha outro." };
}

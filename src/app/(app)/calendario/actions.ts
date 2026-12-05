"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { contatoNoEscopo, type Escopo } from "@/lib/escopo-profissional";
import { sincronizarGoogleAgenda } from "@/lib/google-agenda";

export async function criarAgendamento(formData: FormData) {
  const contactId = String(formData.get("contact_id") ?? "");
  const professionalId = String(formData.get("professional_id") ?? "");
  const dataHora = String(formData.get("data_hora") ?? "");
  const servico = String(formData.get("servico") ?? "").trim();
  const duracaoMinutos = Number(formData.get("duracao_minutos") ?? 30) || 30;

  if (!contactId || !professionalId || !dataHora) return;

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, permissoes, nome, professional_id")
    .eq("id", user.id)
    .maybeSingle();
  if (!perfil) return;

  // Profissional agenda só para si e só para contatos da própria base.
  if (perfil.role === "profissional" && !pode(perfil, "equipe")) {
    if (!perfil.professional_id || professionalId !== perfil.professional_id) return;
    const escopo: Escopo = {
      role: "profissional",
      tenantId: perfil.tenant_id,
      userId: user.id,
      nome: perfil.nome,
      professionalId: perfil.professional_id,
    };
    if (!(await contatoNoEscopo(supabase, escopo, contactId))) return;
  }

  await supabase.from("appointments").insert({
    tenant_id: perfil.tenant_id,
    contact_id: contactId,
    professional_id: professionalId,
    // O campo datetime-local vem sem fuso e o servidor roda em UTC: sem o -03:00 a hora gravaria 3h adiantada.
    data_hora: new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(dataHora) ? dataHora : `${dataHora}-03:00`).toISOString(),
    servico: servico || null,
    duracao_minutos: duracaoMinutos,
    origem: "manual",
    status: "agendado",
  });
  await sincronizarGoogleAgenda(perfil.tenant_id);

  revalidatePath("/calendario");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/dashboard");
}

// ---- Equipe ---------------------------------------------------------------
// Quem entra na equipe entra por convite de e-mail (ver criarConvite em conta/actions.ts), com o tipo
// de acesso escolhido pelo administrador. Aqui fica só o atalho do próprio administrador que também
// atende clientes: coloca ele na agenda sem precisar de convite.

import { bloqueioNovoProfissional } from "@/lib/limite-profissionais";
import { avisarProximoListaEspera } from "@/lib/lista-espera";
import { pode } from "@/lib/permissoes";

export type EuAtendoState = { erro: string | null };

export async function euTambemAtendo(_prev: EuAtendoState): Promise<EuAtendoState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessão expirada, faça login de novo." };

  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, permissoes, nome, professional_id")
    .eq("id", user.id)
    .maybeSingle();
  if (!perfil || perfil.role !== "dono") return { erro: "Só o administrador pode fazer isso." };
  if (perfil.professional_id) return { erro: null };

  const bloqueio = await bloqueioNovoProfissional(supabase, perfil.tenant_id);
  if (bloqueio) return { erro: bloqueio };

  const { data: criado, error } = await supabase
    .from("professionals")
    .insert({ tenant_id: perfil.tenant_id, nome: perfil.nome, comissao_pct: 0 })
    .select("id")
    .single();
  if (error || !criado) return { erro: "Não consegui cadastrar agora. Tente de novo." };

  await supabase.from("users").update({ professional_id: criado.id }).eq("id", user.id);

  revalidatePath("/calendario");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/dashboard");
  return { erro: null };
}

export type AcaoAgendamento = "concluir" | "cancelar" | "remarcar";

/** Concluir, cancelar ou remarcar um agendamento direto pelo calendário. Cancelar avisa o próximo da lista de espera. */
export async function atualizarAgendamento(
  id: string,
  acao: AcaoAgendamento,
  novaDataHora?: string,
): Promise<{ erro: string | null; aviso?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessão expirada, faça login de novo." };

  const { data: ag } = await supabase
    .from("appointments")
    .select("id, tenant_id, professional_id, status")
    .eq("id", id)
    .maybeSingle();
  if (!ag) return { erro: "Não encontramos esse agendamento." };
  if (ag.status === "cancelado") return { erro: "Esse horário já foi cancelado." };
  const { data: quem } = await supabase.from("users").select("role, permissoes, professional_id").eq("id", user.id).maybeSingle();
  if (!pode(quem, "equipe") && ag.professional_id !== quem?.professional_id) return { erro: "Esse horário é de outra pessoa da equipe." };

  if (acao === "concluir") {
    const { error } = await supabase.from("appointments").update({ status: "concluido" }).eq("id", id);
    if (error) return { erro: "Não consegui concluir agora. Tente de novo." };
  } else if (acao === "remarcar") {
    const quando = novaDataHora ? new Date(novaDataHora) : null;
    if (!quando || Number.isNaN(quando.getTime())) return { erro: "Escolha a nova data e hora." };
    if (quando.getTime() < Date.now() - 60 * 1000) return { erro: "Escolha uma data e hora que ainda não passou." };
    const { error } = await supabase
      .from("appointments")
      .update({ data_hora: quando.toISOString(), status: "agendado", confirmado_em: null, lembrete_enviado_em: null })
      .eq("id", id);
    if (error) return { erro: "Não consegui remarcar agora. Tente de novo." };
  } else {
    const { error } = await supabase.from("appointments").update({ status: "cancelado" }).eq("id", id);
    if (error) return { erro: "Não consegui cancelar agora. Tente de novo." };
    let aviso: string | undefined;
    if (ag.professional_id) {
      const { data: cfg } = await supabase.from("bot_settings").select("lista_espera_ativo").maybeSingle();
      if (cfg?.lista_espera_ativo && (await avisarProximoListaEspera(ag.tenant_id, ag.professional_id))) {
        aviso = "Horário cancelado. Já avisamos a próxima pessoa da lista de espera.";
      }
    }
    await sincronizarGoogleAgenda(ag.tenant_id);
    revalidatePath("/calendario");
    revalidatePath("/dashboard/boas-vindas");
    revalidatePath("/dashboard");
    return { erro: null, aviso };
  }

  await sincronizarGoogleAgenda(ag.tenant_id);
  revalidatePath("/calendario");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/dashboard");
  return { erro: null };
}

/**
 * Endereço e horário do negócio: o único lugar do horário (agenda, robô e Ivva leem daqui).
 * O horário vai para tenants.horarios_semana; o endereço vira a entrada "Endereço" da base de conhecimento,
 * que é de onde o robô já lê. Devolve o erro em português, ou null quando salvou.
 */
export async function salvarHorarioNegocio(dados: { semana: Record<string, { abre: string; fecha: string }>; endereco?: string; cidade?: string }): Promise<string | null> {
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const nomes = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
  const semana: Record<string, { abre: string; fecha: string }> = {};
  for (let d = 1; d <= 7; d++) {
    const h = dados.semana?.[String(d)];
    if (!h) continue;
    if (!hhmm.test(h.abre) || !hhmm.test(h.fecha)) return `${nomes[d]}: horário inválido.`;
    if (h.fecha <= h.abre) return `${nomes[d]}: o horário de fechar tem de ser depois do de abrir.`;
    semana[String(d)] = { abre: h.abre, fecha: h.fecha };
  }
  const dias = Object.keys(semana).map(Number);
  if (dias.length === 0) return "Marque pelo menos um dia.";
  const endereco = String(dados.endereco ?? "").trim().slice(0, 300);
  const cidade = String(dados.cidade ?? "").trim().slice(0, 120);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Sua sessão expirou. Entre de novo.";
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.role !== "dono") return "Só o dono do negócio muda o horário.";

  const abertas = Object.values(semana);
  const { error } = await supabase
    .from("tenants")
    .update({
      horarios_semana: semana,
      // Campos antigos acompanham (menor abertura / maior fechamento) para telas e rotinas que ainda os leem.
      horario_abertura: `${abertas.map((h) => h.abre).sort()[0]}:00`,
      horario_fechamento: `${abertas.map((h) => h.fecha).sort().reverse()[0]}:00`,
      dias_funcionamento: dias.sort((a, b) => a - b),
    })
    .eq("id", perfil.tenant_id);
  if (error) return "Não consegui salvar o horário. Tente de novo.";

  if (endereco) {
    const conteudo = `Endereço: ${endereco}${cidade ? ` · ${cidade}` : ""}.`;
    const { data: atual } = await supabase.from("knowledge_base").select("id").eq("tipo", "texto").eq("titulo", "Endereço").limit(1).maybeSingle();
    const r = atual
      ? await supabase.from("knowledge_base").update({ conteudo, categoria: "outros" }).eq("id", atual.id)
      : await supabase.from("knowledge_base").insert({ tenant_id: perfil.tenant_id, tipo: "texto", categoria: "outros", titulo: "Endereço", conteudo });
    if (r.error) return "Horário salvo, mas não consegui salvar o endereço. Tente de novo.";
  }

  for (const rota of ["/calendario", "/robo", "/robo/regras", "/base-conhecimento", "/dashboard", "/dashboard/boas-vindas"]) revalidatePath(rota);
  return null;
}

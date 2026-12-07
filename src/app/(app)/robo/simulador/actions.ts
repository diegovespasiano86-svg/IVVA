"use server";

import { lugarPeloNumero } from "@/lib/quebra-gelo";
import { createClient } from "@/lib/supabase/server";
import { gerarRespostaWhatsApp, type ContextoConversa } from "@/lib/ai";
import { buscarFontesDaResposta } from "@/lib/fontes-resposta";
import type { MidiaParaEnviar } from "@/lib/midias";
import { pode } from "@/lib/permissoes";

export type MensagemSimulada = { remetente: "contato" | "bot"; conteudo: string; midia?: { tipo: "foto" | "video"; url: string; legenda: string } };
export type RespostaSimulada = { resposta?: string; erro?: string; pediuHumano?: boolean; fontes?: string[]; opcoesHorario?: string[]; midias?: MidiaParaEnviar[] };

// Mesmo formato da caixa de seleção do WhatsApp ("sex 27/11 10:00 Diego").
function rotuloHorario(s: { professional_nome: string; data_hora: string }): string {
  const primeiro = s.professional_nome.trim().split(/\s+/)[0] ?? s.professional_nome;
  const d = new Date(s.data_hora);
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", ...o });
  const base = `${f({ weekday: "short" }).replace(".", "")} ${f({ day: "2-digit", month: "2-digit" })} ${f({ hour: "2-digit", minute: "2-digit" })}`;
  const comNome = `${base} ${primeiro}`.trim();
  return comNome.length <= 24 ? comNome : base.slice(0, 24);
}

const MAX_MENSAGENS = 40;
const MAX_CARACTERES = 600;

/**
 * Conversa de teste com a IA do próprio negócio. É o MESMO motor do WhatsApp,
 * com `simulacao: true`: consultas (horários, catálogo, avisos) são reais e
 * qualquer ação que grava ou envia é bloqueada. Nada vai pro cliente.
 * O negócio vem SEMPRE da sessão de quem está logado, nunca do navegador.
 */
export async function simularResposta(historico: MensagemSimulada[]): Promise<RespostaSimulada> {
  if (!Array.isArray(historico) || historico.length === 0 || historico.length > MAX_MENSAGENS) {
    return { erro: "Conversa de teste muito longa. Clique em “Reiniciar” para começar outra." };
  }
  const limpo = historico.map((m) => ({
    remetente: m.remetente === "bot" ? ("bot" as const) : ("contato" as const),
    conteudo: String(m.conteudo ?? "").slice(0, MAX_CARACTERES),
  }));
  if (limpo[limpo.length - 1].remetente !== "contato" || !limpo[limpo.length - 1].conteudo.trim()) {
    return { erro: "Escreva uma mensagem para testar." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessão expirada. Entre de novo." };

  const { data: perfil } = await supabase
    .from("users")
    .select("role, permissoes, tenant_id, tenants(nome, identidade_assistente, horario_abertura, horario_fechamento)")
    .eq("id", user.id)
    .maybeSingle();
  if (!perfil || !pode(perfil, "robo")) return { erro: "Só o dono do negócio pode usar o simulador." };

  // Implantação: o dono já testou como cliente (passo "Testar como cliente"). Falhar aqui não atrapalha o teste.
  // Roda em paralelo com a resposta (que leva segundos): não deixa o teste mais lento.
  if (perfil.role === "dono") {
    void supabase.rpc("implantacao_marcar", { p_chave: "testou_em" }).then(({ error }) => {
      if (error) console.error("[simulador] marca da implantação", error.message);
    });
  }

  const tenant = perfil.tenants as unknown as {
    nome: string;
    identidade_assistente: ContextoConversa["identidadeAssistente"];
    horario_abertura: string | null;
    horario_fechamento: string | null;
  } | null;
  if (!tenant) return { erro: "Negócio não encontrado." };

  const [{ data: profissionais }, { data: cfg }] = await Promise.all([
    supabase.from("professionals").select("id, nome"),
    supabase.from("bot_settings").select("indicacao_recompensa_ativo, indicacao_recompensa_texto, usa_empresa, coletar_nome, coletar_origem, pedir_email_primeiro_contato, pedir_instagram_primeiro_contato").maybeSingle(),
  ]);

  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!secret || !url || !anon) return { erro: "O simulador só funciona no sistema publicado (faltam configurações neste ambiente)." };

  const { data: horarioTexto } = await supabase.rpc("ia_horario_texto", { p_secret: secret, p_tenant_id: perfil.tenant_id });

  const ctx: ContextoConversa = {
    tenantId: perfil.tenant_id,
    tenantNome: tenant.nome,
    identidadeAssistente: tenant.identidade_assistente,
    conversationId: "simulacao",
    contactId: "simulacao",
    // Sem nome, como um cliente novo de verdade: o robô precisa perguntar e se apresentar.
    contactNome: "",
    contactIsNovo: limpo.length <= 1,
    historico: limpo,
    profissionais: profissionais ?? [],
    horarioAbertura: tenant.horario_abertura,
    horarioFechamento: tenant.horario_fechamento,
    horarioTexto: typeof horarioTexto === "string" ? horarioTexto : null,
    usaEmpresa: cfg?.usa_empresa ?? false,
    coletarNome: cfg?.coletar_nome ?? true,
    coletarOrigem: cfg?.coletar_origem ?? true,
    pedirEmail: cfg?.pedir_email_primeiro_contato ?? false,
    pedirInstagram: cfg?.pedir_instagram_primeiro_contato ?? false,
    indicacaoRecompensaAtiva: cfg?.indicacao_recompensa_ativo ?? false,
    indicacaoRecompensaTexto: cfg?.indicacao_recompensa_texto ?? null,
    simulacao: true,
    // Para mostrar o quebra-gelo no teste: finge um cliente do Rio de Janeiro (DDD 21).
    lugarDoCliente: lugarPeloNumero("5521999990000"),
  };

  // Limite diário por negócio: cada teste usa a IA (e custa).
  const { data: liberado } = await supabase.rpc("ia_registrar_uso", { p_tipo: "simulador", p_limite: 60 });
  if (liberado !== true) return { erro: "Você atingiu o limite de 60 testes por dia. Volte amanhã." };

  try {
    const r = await gerarRespostaWhatsApp(ctx, secret, url, anon);
    // "Base consultada": os itens da base mais ligados à pergunta (mesma busca que o robô usa). Aproximado; falha aqui não atrapalha.
    const fontes = await buscarFontesDaResposta({ url, anon, secret, tenantId: perfil.tenant_id, pergunta: limpo[limpo.length - 1].conteudo });
    return { resposta: r.resposta, pediuHumano: r.handoffSolicitado, fontes, opcoesHorario: (r.opcoesHorario ?? []).map(rotuloHorario), midias: r.midias };
  } catch (e) {
    console.error("[simulador] falha ao gerar resposta de teste", e);
    return { erro: "Não foi possível gerar a resposta de teste agora. Tente de novo em instantes." };
  }
}

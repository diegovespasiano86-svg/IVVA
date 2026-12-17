"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { hashPin } from "@/lib/pin";
import { temRecurso } from "@/lib/planos";
import { acharVoz } from "@/lib/vozes";
import { pode } from "@/lib/permissoes";
import { lerEstilo } from "@/lib/estilo-robo";

export async function atualizarIdentidadeAssistente(
  _prevState: string | undefined,
  formData: FormData,
) {
  const nomeAssistente = String(formData.get("nome_assistente") ?? "").trim();
  const tom = String(formData.get("tom") ?? "").trim();
  const horarioAtendimento = String(formData.get("horario_atendimento") ?? "").trim();
  const antecedenciaBruta = Number(String(formData.get("antecedencia_minima_horas") ?? "0").replace(",", "."));
  const antecedenciaHoras = Number.isFinite(antecedenciaBruta) ? Math.min(720, Math.max(0, Math.round(antecedenciaBruta))) : 0;
  const timbre = acharVoz(formData.get("voz_timbre")) ?? acharVoz("nova")!;
  const quebraGelo = {
    ativo: formData.get("quebra_gelo_ativo") === "on",
    mensagens: [1, 2, 3].includes(Number(formData.get("quebra_gelo_msgs"))) ? Number(formData.get("quebra_gelo_msgs")) : 1,
    tom: ["caloroso", "animado", "discreto", "formal", "humorado"].includes(String(formData.get("quebra_gelo_tom"))) ? String(formData.get("quebra_gelo_tom")) : "caloroso",
  };
  let estilo = {};
  try {
    estilo = lerEstilo(JSON.parse(String(formData.get("estilo") ?? "{}")));
  } catch {
    return "Não consegui ler as escolhas. Atualize a página.";
  }
  const regrasTexto = String(formData.get("regras") ?? "");
  const regras = regrasTexto
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Sessão expirada, faça login de novo.";

  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, permissoes")
    .eq("id", user.id)
    .maybeSingle();

  if (!perfil || !pode(perfil, "robo")) {
    return "Só o dono do negócio pode configurar o atendimento.";
  }

  const { error } = await supabase
    .from("tenants")
    .update({
      antecedencia_minima_horas: antecedenciaHoras,
      identidade_assistente: {
        nome_assistente: nomeAssistente || undefined,
        tom: tom || undefined,
        horario_atendimento: horarioAtendimento || undefined,
        voz: timbre.genero,
        voz_timbre: timbre.id,
        regras,
        link_calendario: formData.get("link_calendario") === "on",
        quebra_gelo: quebraGelo,
        estilo,
      },
    })
    .eq("id", perfil.tenant_id);

  if (error) {
    return "Não consegui salvar. Tenta de novo.";
  }

  revalidatePath("/robo");
  revalidatePath("/dashboard/boas-vindas");
  return "ok";
}

export async function atualizarBotSettings(
  _prevState: string | undefined,
  formData: FormData,
) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Sessão expirada, faça login de novo.";

  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, permissoes, tenants(plano)")
    .eq("id", user.id)
    .maybeSingle();

  if (!perfil || !pode(perfil, "robo")) {
    return "Só o dono do negócio pode configurar isso.";
  }

  const plano = (perfil.tenants as unknown as { plano: string } | null)?.plano;
  const audioLiberado = temRecurso(plano, "resposta_por_audio");
  const filaEsperaLiberada = temRecurso(plano, "fila_espera");
  const reengajamentoLiberado = temRecurso(plano, "reengajamento_automatico");
  const adminWhatsappLiberado = temRecurso(plano, "admin_pelo_whatsapp");

  const posVendaDelay = String(formData.get("pos_venda_delay") ?? "1d");
  const novoPin = adminWhatsappLiberado ? String(formData.get("admin_pin") ?? "").trim() : "";

  if (novoPin && !/^\d{4,6}$/.test(novoPin)) {
    return "O PIN precisa ter de 4 a 6 dígitos numéricos.";
  }

  const dados: Record<string, unknown> = {
    tenant_id: perfil.tenant_id,
    pos_venda_ativo: formData.get("pos_venda_ativo") === "on",
    pos_venda_delay: posVendaDelay,
    pos_venda_mensagem: String(formData.get("pos_venda_mensagem") ?? "").trim() || null,
    reengajamento_ativo: reengajamentoLiberado && formData.get("reengajamento_ativo") === "on",
    reengajamento_dias_inatividade: Number(formData.get("reengajamento_dias_inatividade") ?? 60) || 60,
    link_avaliacao_google: String(formData.get("link_avaliacao_google") ?? "").trim() || null,
    aniversario_ativo: formData.get("aniversario_ativo") === "on",
    aniversario_dias_antecedencia: Number(formData.get("aniversario_dias_antecedencia") ?? 0) || 0,
    aniversario_mensagem: String(formData.get("aniversario_mensagem") ?? "").trim() || null,
    admin_whatsapp_numero: adminWhatsappLiberado ? String(formData.get("admin_whatsapp_numero") ?? "").trim() || null : null,
    upsell_template_nome: String(formData.get("upsell_template_nome") ?? "").trim() || null,
    lista_espera_ativo: filaEsperaLiberada && formData.get("lista_espera_ativo") === "on",
    modo_sugerir: formData.get("modo_sugerir") === "on",
    indicacao_recompensa_ativo: formData.get("indicacao_recompensa_ativo") === "on",
    indicacao_recompensa_texto:
      String(formData.get("indicacao_recompensa_texto") ?? "").trim() || null,
    // Trava no servidor também — mesmo que alguém force o campo no HTML,
    // só grava true se o plano realmente incluir o recurso.
    responder_audio_ativo: audioLiberado && formData.get("responder_audio_ativo") === "on",
    audio_minimo: [1, 2, 3].includes(Number(formData.get("audio_minimo"))) ? Number(formData.get("audio_minimo")) : 2,
    audio_contagem: formData.get("audio_contagem") === "somadas" ? "somadas" : "seguidas",
    updated_at: new Date().toISOString(),
  };

  // PIN só é trocado se o dono digitou um novo — campo fica sempre vazio
  // na tela (nunca mostramos o PIN salvo de volta).
  if (novoPin) {
    dados.admin_pin_hash = hashPin(novoPin);
  }

  const { error } = await supabase
    .from("bot_settings")
    .upsert(dados, { onConflict: "tenant_id" });

  if (error) {
    return "Não consegui salvar. Tenta de novo.";
  }

  revalidatePath("/robo/automacoes");
  return "ok";
}

/** Pausa ou retoma o robô (pílula do topo). Pausado, as conversas abertas passam para a equipe. */
export async function pausarRobo(pausar: boolean): Promise<{ erro?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("robo_pausar", { p_pausar: pausar });
  if (error) {
    console.error("[robô] pausar", error.message);
    return { erro: "Não consegui agora. Tente de novo." };
  }
  revalidatePath("/", "layout");
  return {};
}

import { lugarPeloNumero } from "@/lib/quebra-gelo";
import { marcaRecebida } from "@/lib/midia-recebida";
import { ehNumeroDaIvva, pediuAcessoBlack, respostaAcessoBlack } from "@/lib/acesso-black";
import { createHmac, timingSafeEqual } from "crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  sendWhatsAppText,
  sendWhatsAppAudio,
  sendWhatsAppInteractiveList,
  sendWhatsAppMedia,
  baixarMidiaWhatsApp,
  erroDeContaWhatsApp,
  type WhatsAppCreds,
  mostrarDigitando,
} from "@/lib/whatsapp";
import { buscarFontesDaResposta } from "@/lib/fontes-resposta";
import { sincronizarGoogleAgenda } from "@/lib/google-agenda";
import { gerarRespostaWhatsApp, type ContextoConversa, type ResultadoIA } from "@/lib/ai";
import { gerarRespostaAdmin } from "@/lib/admin-ai";
import { consumirConversaIA } from "@/lib/uso-ia";
import { verifyPin } from "@/lib/pin";
import { ehConfirmacaoEncerramento, textoEncerradaPeloCliente } from "@/lib/robo-humano";
import { estiloDoTenant } from "@/lib/estilo-tenant";
import { transcreverAudio } from "@/lib/transcricao";
import { gerarFala } from "@/lib/fala";
import { vozDoNegocio } from "@/lib/vozes";
import { precisaIrEmTexto } from "@/lib/resposta-em-texto";
import { parseHistoricoPayload, parseContatoSyncPayload } from "@/lib/whatsapp-historico";

// Verificação inicial do webhook — a Meta chama essa rota com um GET pra
// confirmar que o endpoint é nosso antes de ativar o recebimento de eventos.
// O atendimento pode encadear várias consultas e chamadas à IA; garante o tempo máximo permitido no plano.
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }

  return new NextResponse("Forbidden", { status: 403 });
}

// A Meta assina todo POST com HMAC-SHA256 do corpo bruto, usando o App
// Secret. Sem checar isso, qualquer um que descobrisse essa URL conseguiria
// injetar mensagens falsas em qualquer conversa de qualquer tenant.
function assinaturaValida(rawBody: string, assinaturaHeader: string | null): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) {
    console.error("[whatsapp webhook] WHATSAPP_APP_SECRET não configurado — recusando por segurança");
    return false;
  }
  if (!assinaturaHeader?.startsWith("sha256=")) return false;

  const esperada = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const recebida = assinaturaHeader.slice("sha256=".length);

  const a = Buffer.from(esperada, "hex");
  const b = Buffer.from(recebida, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

type WhatsAppWebhookBody = {
  entry?: {
    // Pra webhooks de objeto "whatsapp_business_account" (template,
    // qualidade, account_update...), esse id É o WABA id.
    id?: string;
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { profile?: { name?: string }; wa_id?: string }[];
        messages?: {
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          interactive?: {
            type?: string;
            list_reply?: { id?: string; title?: string };
            button_reply?: { id?: string; title?: string };
          };
          image?: { id?: string; mime_type?: string; caption?: string };
          audio?: { id?: string; mime_type?: string };
          video?: { caption?: string };
          document?: { caption?: string };
        }[];
        // Avisos de entrega e leitura das mensagens que a gente enviou.
        statuses?: { id?: string; status?: string; pricing?: { category?: string; type?: string }; errors?: { code?: number }[] }[];
        // account_update (Coexistência): evento de conexão/desconexão da
        // conta — não tem metadata.phone_number_id, o número vem direto
        // no campo phone_number.
        event?: string;
        phone_number?: string;
        // message_template_status_update / message_template_quality_update
        message_template_name?: string;
        reason?: string;
        new_quality_score?: string;
        // phone_number_quality_update
        display_phone_number?: string;
        current_limit?: string;
        // history / smb_app_state_sync (Coexistência)
        history?: unknown;
        state_sync?: unknown;
      };
    }[];
  }[];
};

export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  if (!assinaturaValida(rawBody, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const body: WhatsAppWebhookBody = JSON.parse(rawBody);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const internalSecret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;

  if (!internalSecret) {
    console.error("[whatsapp webhook] WHATSAPP_WEBHOOK_INTERNAL_SECRET não configurado");
    return NextResponse.json({ received: true });
  }

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;

      // Coexistência: conexão/desconexão da conta (ex: dono desliga pelo
      // próprio app do WhatsApp Business) e sincronização de contatos e
      // histórico. Cada um tem formato próprio — trata à parte e não cai
      // no fluxo de mensagem normal abaixo.
      if (change.field === "account_update") {
        await processarAccountUpdate({ supabaseUrl, anonKey, internalSecret, value: value ?? {} });
        continue;
      }
      if (change.field === "history") {
        const phoneNumberIdSync = value?.metadata?.phone_number_id;
        if (phoneNumberIdSync) {
          await processarHistorico({ supabaseUrl, anonKey, internalSecret, phoneNumberId: phoneNumberIdSync, value });
        }
        continue;
      }
      if (change.field === "smb_app_state_sync") {
        const phoneNumberIdSync = value?.metadata?.phone_number_id;
        if (phoneNumberIdSync) {
          await processarContatoSync({ supabaseUrl, anonKey, internalSecret, phoneNumberId: phoneNumberIdSync, value });
        }
        continue;
      }
      if (change.field === "smb_message_echoes") {
        const phoneNumberIdSync = value?.metadata?.phone_number_id;
        if (phoneNumberIdSync) {
          // Pausa o robô primeiro (é o que importa em tempo real); depois guarda o registro.
          await registrarEcoHumano({ supabaseUrl, anonKey, internalSecret, phoneNumberId: phoneNumberIdSync, value: value ?? {} });
          await registrarSyncEvent({
            supabaseUrl,
            anonKey,
            internalSecret,
            phoneNumberId: phoneNumberIdSync,
            field: change.field,
            payload: value,
          });
        }
        continue;
      }

      // Template aprovado/rejeitado/pausado — pausa só a automação que usa
      // esse template específico (upsell em massa hoje), nunca o
      // atendimento normal.
      if (
        (change.field === "message_template_status_update" || change.field === "message_template_quality_update") &&
        value?.message_template_name
      ) {
        await processarTemplateStatus({
          supabaseUrl,
          anonKey,
          internalSecret,
          businessAccountId: entry.id ?? "",
          templateNome: value.message_template_name,
          field: change.field,
          evento: value.event,
          qualidade: value.new_quality_score,
          motivo: value.reason,
        });
        continue;
      }

      // Qualidade do número caindo — mais sério que um template, pausa
      // TODAS as automações proativas do negócio por 48h (não o
      // atendimento reativo a cliente).
      if (change.field === "phone_number_quality_update") {
        await processarQualidadeNumero({
          supabaseUrl,
          anonKey,
          internalSecret,
          phoneNumberId: value?.metadata?.phone_number_id,
          displayPhoneNumber: value?.display_phone_number,
          evento: value?.event,
          currentLimit: value?.current_limit,
        });
        continue;
      }

      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      // Preço de cada mensagem (franquia da Meta) e recusa por falta de pagamento (erro 131042).
      const cobradas = (value?.statuses ?? []).filter((st) => st.id && st.pricing?.category).map((st) => ({ id: st.id, categoria: st.pricing?.category, tipo: st.pricing?.type }));
      const semPagamento = (value?.statuses ?? []).some((st) => st.status === "failed" && st.errors?.some((e) => e.code === 131042));
      if (cobradas.length > 0 || semPagamento) {
        try {
          const supabase = createClient(supabaseUrl, anonKey);
          const { error } = await supabase.rpc("meta_registrar", { p_secret: internalSecret, p_phone_number_id: phoneNumberId, p_itens: cobradas, p_falha: semPagamento ? 131042 : null });
          if (error) console.error("[whatsapp webhook] falha ao registrar preço da Meta:", error.message);
        } catch (err) {
          console.error("[whatsapp webhook] falha ao registrar preço da Meta", err);
        }
      }

      // Entregue/lido: só interessa para as campanhas (a função ignora ids que não são de campanha).
      const avisos = (value?.statuses ?? [])
        .filter((st) => st.id && (st.status === "delivered" || st.status === "read"))
        .map((st) => ({ id: st.id, status: st.status }));
      if (avisos.length > 0) {
        try {
          const supabase = createClient(supabaseUrl, anonKey);
          const { error } = await supabase.rpc("campanha_registrar_status", { p_secret: internalSecret, p_itens: avisos });
          if (error) console.error("[whatsapp webhook] falha ao registrar entrega/leitura:", error.message);
        } catch (err) {
          console.error("[whatsapp webhook] falha ao registrar entrega/leitura", err);
        }
      }

      for (const msg of value?.messages ?? []) {
        if (!msg.from) continue;

        // Mensagem de texto normal, lista/botão interativo, áudio (vira
        // texto transcrito) ou imagem (vai como anexo multimodal pra IA).
        let content: string | null = null;
        let botaoId: string | null = null;
        let midia: { id: string; mimeType: string; tipo: "image" | "audio" } | null = null;
        // Vídeo, documento e figurinha: só o aviso aparece na caixa; o arquivo não é baixado.
        let somenteAviso = false;

        if (msg.type === "text") {
          content = msg.text?.body ?? "";
        } else if (msg.type === "interactive") {
          const reply = msg.interactive?.list_reply ?? msg.interactive?.button_reply;
          if (reply?.title) content = `Escolho: ${reply.title}`;
          botaoId = msg.interactive?.button_reply?.id ?? null;
        } else if (msg.type === "image" && msg.image?.id) {
          content = marcaRecebida("imagem", msg.image.caption);
          midia = { id: msg.image.id, mimeType: msg.image.mime_type ?? "image/jpeg", tipo: "image" };
        } else if (msg.type === "audio" && msg.audio?.id) {
          content = ""; // resolvido depois de transcrever, dentro de processarMensagem
          midia = { id: msg.audio.id, mimeType: msg.audio.mime_type ?? "audio/ogg", tipo: "audio" };
        } else if (msg.type === "video" || msg.type === "document" || msg.type === "sticker") {
          somenteAviso = true;
          content =
            msg.type === "video"
              ? marcaRecebida("vídeo", msg.video?.caption)
              : msg.type === "document"
                ? marcaRecebida("documento", msg.document?.caption)
                : marcaRecebida("figurinha");
        }

        if (content === null) continue;

        const contactName = value?.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name;

        try {
          await processarMensagem({
            supabaseUrl,
            anonKey,
            internalSecret,
            phoneNumberId,
            waId: msg.from,
            waMessageId: msg.id ?? null,
            contactName: contactName ?? null,
            content,
            botaoId,
            midia,
            somenteAviso,
          });
        } catch (err) {
          // Uma falha (IA fora do ar, erro de rede) não pode derrubar o
          // webhook inteiro nem travar as outras mensagens do lote.
          console.error("[whatsapp webhook] falha ao processar mensagem", err);
        }
      }
    }
  }

  return NextResponse.json({ received: true });
}

// Evento de conexão/desconexão da Coexistência. O mais importante pra
// tratar agora é PARTNER_REMOVED: o dono desconectou pelo próprio app do
// WhatsApp Business (não tem como usar o Deregister API nesse caso), então
// a gente precisa saber marcar a conta como desconectada aqui também.
async function processarAccountUpdate(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  value: { event?: string; phone_number?: string };
}) {
  const { supabaseUrl, anonKey, internalSecret, value } = params;
  if (value.event !== "PARTNER_REMOVED" || !value.phone_number) return;

  const supabase = createClient(supabaseUrl, anonKey);
  const { error } = await supabase.rpc("whatsapp_marcar_status", {
    p_secret: internalSecret,
    p_phone_number_id: value.phone_number,
    p_status: "desconectado",
  });
  if (error) {
    console.error("[whatsapp webhook] falha ao marcar conta desconectada (account_update)", error);
  }
}

// Histórico de até 180 dias (Coexistência) — parseia o payload oficial da
// Meta e grava mensagem por mensagem + estatística agregada por contato.
// NUNCA cria um contato "oficial" no funil sozinho — isso só vira contato
// de verdade quando o dono confirma na tela de revisão.
async function processarHistorico(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  phoneNumberId: string;
  value: {
    metadata?: { display_phone_number?: string; phone_number_id?: string };
    history?: unknown;
  };
}) {
  const { supabaseUrl, anonKey, internalSecret, phoneNumberId, value } = params;

  const mensagens = parseHistoricoPayload(
    value as Parameters<typeof parseHistoricoPayload>[0],
    value.metadata?.display_phone_number,
  );
  if (mensagens.length === 0) return;

  const supabase = createClient(supabaseUrl, anonKey);
  const { error } = await supabase.rpc("whatsapp_registrar_historico_mensagens", {
    p_secret: internalSecret,
    p_phone_number_id: phoneNumberId,
    p_mensagens: mensagens,
  });
  if (error) {
    console.error("[whatsapp webhook] falha ao registrar histórico", error);
  }
}

// Lista de contatos do WhatsApp Business do cliente (Coexistência) — só
// guarda o nome sugerido, não cria contato oficial.
async function processarContatoSync(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  phoneNumberId: string;
  value: { state_sync?: unknown };
}) {
  const { supabaseUrl, anonKey, internalSecret, phoneNumberId, value } = params;

  const contatos = parseContatoSyncPayload(value as Parameters<typeof parseContatoSyncPayload>[0]);
  if (contatos.length === 0) return;

  const supabase = createClient(supabaseUrl, anonKey);
  // A agenda chega com centenas de contatos de uma vez: gravar um por um estourava os 60 s.
  const unicos = [...new Map(contatos.map((c) => [`${c.telefone}|${c.action}`, c])).values()];
  const LOTE = 20;
  for (let i = 0; i < unicos.length; i += LOTE) {
    const resultados = await Promise.all(
      unicos.slice(i, i + LOTE).map((contato) =>
        supabase.rpc("whatsapp_registrar_contato_sync", {
          p_secret: internalSecret,
          p_phone_number_id: phoneNumberId,
          p_telefone: contato.telefone,
          p_nome: contato.nome,
          p_action: contato.action,
        }),
      ),
    );
    for (const { error } of resultados) {
      if (error) console.error("[whatsapp webhook] falha ao registrar contato sync", error);
    }
  }
}

type EcoMensagem = {
  id?: string;
  to?: string;
  type?: string;
  text?: { body?: string };
};

const ROTULO_MIDIA: Record<string, string> = {
  image: "[imagem]",
  audio: "[áudio]",
  video: "[vídeo]",
  document: "[documento]",
  sticker: "[figurinha]",
};

// O administrador respondeu pelo app do WhatsApp Business (coexistência):
// registra a mensagem no histórico e passa a conversa para "humano" na hora,
// pra o robô não falar por cima. Se a função nova ainda não existir no banco,
// só loga e segue (o evento já foi guardado no registro de sincronização).
async function registrarEcoHumano(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  phoneNumberId: string;
  value: { message_echoes?: EcoMensagem[]; contacts?: { wa_id?: string; profile?: { name?: string } }[] };
}) {
  const { supabaseUrl, anonKey, internalSecret, phoneNumberId, value } = params;
  const supabase = createClient(supabaseUrl, anonKey);
  for (const eco of value.message_echoes ?? []) {
    const waId = eco.to;
    if (!waId) continue;
    const texto = eco.text?.body ?? ROTULO_MIDIA[eco.type ?? ""] ?? "";
    const nome = value.contacts?.find((c) => c.wa_id === waId)?.profile?.name ?? null;
    const { error } = await supabase.rpc("whatsapp_registrar_echo_humano", {
      p_secret: internalSecret,
      p_phone_number_id: phoneNumberId,
      p_wa_id: waId,
      p_wa_message_id: eco.id ?? null,
      p_content: texto,
      p_contact_name: nome,
    });
    if (error) {
      console.error("[whatsapp webhook] falha ao registrar resposta do administrador pelo celular", error);
    }
  }
}

// Guarda os webhooks de sincronização (eco de mensagens do app) pra
// processar depois — nada se perde enquanto isso.
async function registrarSyncEvent(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  phoneNumberId: string;
  field: string;
  payload: unknown;
}) {
  const { supabaseUrl, anonKey, internalSecret, phoneNumberId, field, payload } = params;
  const supabase = createClient(supabaseUrl, anonKey);
  const { error } = await supabase.rpc("whatsapp_registrar_sync_event", {
    p_secret: internalSecret,
    p_phone_number_id: phoneNumberId,
    p_field: field,
    p_payload: payload,
  });
  if (error) {
    console.error(`[whatsapp webhook] falha ao registrar sync event (${field})`, error);
  }
}

const STATUS_TEMPLATE_BLOQUEIA = new Set(["REJECTED", "PAUSED", "DISABLED"]);

// message_template_status_update (aprovado/rejeitado/pausado/desabilitado)
// e message_template_quality_update (score de qualidade caindo, prevenção
// antes de virar rejeição de fato) caem os dois aqui — mesma lógica de
// bloquear/liberar a automação que usa o template.
async function processarTemplateStatus(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  businessAccountId: string;
  templateNome: string;
  field: "message_template_status_update" | "message_template_quality_update";
  evento?: string;
  qualidade?: string;
  motivo?: string;
}) {
  const { supabaseUrl, anonKey, internalSecret, businessAccountId, templateNome, field, evento, qualidade, motivo } =
    params;
  if (!businessAccountId) return;

  let bloqueado: boolean;
  let motivoFinal: string | null = motivo ?? null;

  if (field === "message_template_status_update") {
    if (evento === "APPROVED") {
      bloqueado = false;
    } else if (STATUS_TEMPLATE_BLOQUEIA.has(evento ?? "")) {
      bloqueado = true;
    } else {
      // PENDING, IN_APPEAL etc — nada a fazer ainda.
      return;
    }
  } else {
    // message_template_quality_update: RED é prevenção — pausa antes de
    // virar rejeição de verdade. Recupera se voltar pra GREEN/YELLOW.
    bloqueado = (qualidade ?? "").toUpperCase() === "RED";
    motivoFinal = motivoFinal ?? `Qualidade do template caiu para ${qualidade}`;
  }

  const supabase = createClient(supabaseUrl, anonKey);
  const { error } = await supabase.rpc("whatsapp_processar_template_status", {
    p_secret: internalSecret,
    p_business_account_id: businessAccountId,
    p_template_nome: templateNome,
    p_bloqueado: bloqueado,
    p_motivo: motivoFinal,
  });
  if (error) {
    console.error(`[whatsapp webhook] falha ao processar ${field}`, error);
  }
}

const EVENTOS_QUALIDADE_NUMERO_RUIM = new Set(["FLAGGED", "RESTRICTED", "UNAVAILABLE"]);

// phone_number_quality_update — afeta o número inteiro, pausa 48h de
// automações proativas por segurança. O payload às vezes só traz
// display_phone_number, sem metadata.phone_number_id.
async function processarQualidadeNumero(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  phoneNumberId?: string;
  displayPhoneNumber?: string;
  evento?: string;
  currentLimit?: string;
}) {
  const { supabaseUrl, anonKey, internalSecret, phoneNumberId, displayPhoneNumber, evento, currentLimit } = params;
  if (!phoneNumberId && !displayPhoneNumber) return;

  const pausar = EVENTOS_QUALIDADE_NUMERO_RUIM.has(evento ?? "");
  const qualidade = evento ?? currentLimit ?? "desconhecida";

  const supabase = createClient(supabaseUrl, anonKey);
  const { error } = await supabase.rpc("whatsapp_processar_qualidade_numero", {
    p_secret: internalSecret,
    p_phone_number_id: phoneNumberId ?? null,
    p_display_phone_number: displayPhoneNumber ?? null,
    p_qualidade: qualidade,
    p_pausar: pausar,
  });
  if (error) {
    console.error("[whatsapp webhook] falha ao processar phone_number_quality_update", error);
  }
}

// Pedido de parar de receber mensagens: palavra-chave EXATA e curta, tratada sem IA, em qualquer
// estado da conversa. ("cancelar" sozinho fica de fora: pode ser cancelar um horário.)
const PEDIDO_DE_PARAR = /^\s*(parar|pare|sair|stop|descadastrar|n[aã]o quero (mais )?receber( mensagens)?)\s*[.!]*\s*$/i;

type ResultadoInbound = {
  erro?: string;
  tenant_id: string;
  tenant_nome: string;
  identidade_assistente: ContextoConversa["identidadeAssistente"];
  contact_email?: string | null;
  horario_abertura: string | null;
  horario_fechamento: string | null;
  conversation_id: string;
  conversation_status: string;
  contact_id: string;
  contact_nome: string;
  contact_telefone: string;
  contact_is_novo: boolean;
  contact_como_conheceu?: string | null;
  whatsapp_phone_number_id: string;
  whatsapp_access_token: string;
  historico: { remetente: "contato" | "bot" | "humano"; conteudo: string; created_at?: string }[];
  profissionais: { id: string; nome: string }[];
  indicacao_recompensa_ativo: boolean;
  indicacao_recompensa_texto: string | null;
  historico_antigo_resumo: string | null;
  historico_antigo_classificacao: string | null;
};

// Manda a resposta (texto, e a lista de horários clicável quando fizer
// sentido) e registra o resultado — usado tanto pela resposta normal da
// IA quanto pelo atalho de confirmação de agendamento abaixo.
async function enviarRespostaEregistrar(params: {
  supabase: SupabaseClient;
  internalSecret: string;
  creds: WhatsAppCreds;
  waId: string;
  resposta: string;
  resultado: ResultadoInbound;
  opcoesHorario?: { professional_id: string; professional_nome: string; data_hora: string }[];
  viaAudio?: boolean;
  fontes?: string[];
  midias?: ResultadoIA["midias"];
}) {
  const { supabase, internalSecret, creds, waId, resposta, resultado, opcoesHorario, viaAudio, fontes, midias } = params;

  let envio: { messages?: { id?: string }[] } | undefined;
  let enviouPorAudio = false;

  // Tenta responder em áudio quando o gatilho mandou (streak de voz +
  // toggle + plano) — qualquer falha (TTS indisponível, upload, envio)
  // cai graciosamente pra texto, nunca deixa o cliente sem resposta.
  if (viaAudio && !precisaIrEmTexto(resposta, Boolean(opcoesHorario?.length))) {
    try {
      // os asteriscos do negrito não são para ler em voz alta
      const fala = await gerarFala(resposta.replace(/\*/g, ""), vozDoNegocio(resultado.identidade_assistente));
      if (fala) {
        envio = await sendWhatsAppAudio(creds, waId, fala.base64, fala.mimeType);
        enviouPorAudio = true;
      }
    } catch (err) {
      console.error("[whatsapp webhook] falha ao responder em áudio — caindo pra texto", err);
    }
  }

  if (!enviouPorAudio) {
    try {
      envio = await sendWhatsAppText(creds, waId, resposta);
    } catch (err) {
      console.error("[whatsapp webhook] falha ao ENVIAR resposta pro WhatsApp", err);
      // Só problema de conta/token derruba a conexão; falha com um destinatário não.
      if (erroDeContaWhatsApp(err)) {
        await supabase.rpc("record_whatsapp_send_failure", {
          p_secret: internalSecret,
          p_tenant_id: resultado.tenant_id,
          p_erro: err instanceof Error ? err.message : "Falha desconhecida ao enviar mensagem",
        });
      }
      return;
    }
  }

  await supabase.rpc("record_whatsapp_send_success", {
    p_secret: internalSecret,
    p_tenant_id: resultado.tenant_id,
  });

  await supabase.rpc("record_bot_reply", {
    p_secret: internalSecret,
    p_conversation_id: resultado.conversation_id,
    p_conteudo: resposta,
    p_wa_message_id: envio?.messages?.[0]?.id ?? null,
    p_fontes: fontes && fontes.length > 0 ? fontes : null,
  });

  // Fotos e vídeos escolhidos pelo robô. Cada um enviado vira uma linha no histórico; falha não derruba o resto.
  for (const m of midias ?? []) {
    try {
      const enviado = await sendWhatsAppMedia(creds, waId, m.tipo, m.url, m.legenda);
      await supabase.rpc("record_bot_reply", {
        p_secret: internalSecret,
        p_conversation_id: resultado.conversation_id,
        p_conteudo: m.registro,
        p_wa_message_id: enviado.messages?.[0]?.id ?? null,
        p_fontes: null,
      });
    } catch (err) {
      console.error("[whatsapp webhook] falha ao mandar foto/vídeo", err);
    }
  }

  // Lista clicável com os horários — mandada como mensagem separada, logo
  // depois do texto. Falha aqui não é grave (o cliente já recebeu a
  // resposta em texto, só não ganha os botões) — só loga.
  if (opcoesHorario && opcoesHorario.length > 0) {
    try {
      const rows = opcoesHorario.map((s) => ({
        id: `Escolho: ${formatarSlot(s)}`.slice(0, 200),
        title: formatarSlot(s),
      }));
      await sendWhatsAppInteractiveList(creds, waId, "Toca pra escolher:", "Ver horários", rows);
    } catch (err) {
      console.error("[whatsapp webhook] falha ao mandar lista de horários", err);
    }
  }
}

function formatarSlot(slot: { professional_id: string; professional_nome: string; data_hora: string }): string {
  const primeiroNome = slot.professional_nome.trim().split(/\s+/)[0] ?? slot.professional_nome;
  const quando = new Date(slot.data_hora);
  const fmt = (o: Intl.DateTimeFormatOptions) => quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", ...o });
  // Ex.: "sex 27/11 10:00" (cabe no limite de 24 caracteres do WhatsApp; com o profissional, se houver espaço).
  const base = `${fmt({ weekday: "short" }).replace(".", "")} ${fmt({ day: "2-digit", month: "2-digit" })} ${fmt({ hour: "2-digit", minute: "2-digit" })}`;
  // Negócio que não mostra o profissional manda o nome vazio.
  const comNome = `${base} ${primeiroNome}`.trim();
  return comNome.length <= 24 ? comNome : base.slice(0, 24);
}

type AdminIdentificado = {
  eh_admin: true;
  tenant_id: string;
  tenant_nome: string;
  access_token: string;
  admin_pin_hash: string;
  autenticado_em: string | null;
  tentativas_falhas: number;
  bloqueado_ate: string | null;
  bot_pausado: boolean;
  upsell_template_nome: string | null;
};

// Canal de gestão: o dono manda comando pro robô de um número cadastrado
// como admin em Conta > Configurações do robô. Nunca vira contato/
// conversa de CRM — é um fluxo totalmente à parte, com PIN pra confirmar
// identidade (senha não serve: ficaria gravada pra sempre naquele chat).
async function processarMensagemAdmin(params: {
  supabase: SupabaseClient;
  internalSecret: string;
  admin: AdminIdentificado;
  phoneNumberId: string;
  waId: string;
  content: string;
}) {
  const { supabase, internalSecret, admin, phoneNumberId, waId, content } = params;
  const creds: WhatsAppCreds = { phoneNumberId, token: admin.access_token };

  const enviar = async (texto: string) => {
    try {
      await sendWhatsAppText(creds, waId, texto);
      await supabase.rpc("record_whatsapp_send_success", { p_secret: internalSecret, p_tenant_id: admin.tenant_id });
    } catch (err) {
      console.error("[whatsapp webhook][admin] falha ao enviar", err);
      if (erroDeContaWhatsApp(err)) {
        await supabase.rpc("record_whatsapp_send_failure", {
          p_secret: internalSecret,
          p_tenant_id: admin.tenant_id,
          p_erro: err instanceof Error ? err.message : "Falha ao enviar mensagem no canal do dono",
        });
      }
    }
  };

  if (admin.bloqueado_ate && new Date(admin.bloqueado_ate) > new Date()) {
    const horario = new Date(admin.bloqueado_ate).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    });
    await enviar(`Canal bloqueado por tentativas erradas de PIN. Tenta de novo às ${horario}.`);
    return;
  }

  const autenticado =
    admin.autenticado_em !== null && Date.now() - new Date(admin.autenticado_em).getTime() < 15 * 60 * 1000;

  if (!autenticado) {
    const pinDigitado = content.trim();
    if (!/^\d{4,6}$/.test(pinDigitado)) {
      await enviar("Oi! Pra usar os comandos de gestão, manda seu PIN.");
      return;
    }
    if (!verifyPin(pinDigitado, admin.admin_pin_hash)) {
      const { data: falhaData } = await supabase.rpc("admin_registrar_falha_pin", {
        p_secret: internalSecret,
        p_tenant_id: admin.tenant_id,
      });
      const bloqueado = Boolean((falhaData as { bloqueado?: boolean } | null)?.bloqueado);
      await enviar(
        bloqueado
          ? "PIN incorreto 3x seguidas — canal bloqueado por 1h por segurança."
          : "PIN incorreto, tenta de novo.",
      );
      return;
    }
    await supabase.rpc("admin_marcar_autenticado", { p_secret: internalSecret, p_tenant_id: admin.tenant_id });
    await enviar(
      "Autenticado! O que você quer fazer? Posso: criar promoção, chamar um cliente, disparar oferta em massa, mostrar o resumo do dia, ou pausar/retomar o robô.",
    );
    return;
  }

  await supabase.rpc("admin_registrar_mensagem", {
    p_secret: internalSecret,
    p_tenant_id: admin.tenant_id,
    p_remetente: "admin",
    p_conteudo: content,
  });
  await supabase.rpc("admin_renovar_sessao", { p_secret: internalSecret, p_tenant_id: admin.tenant_id });

  const { data: historicoData } = await supabase.rpc("admin_historico_recente", {
    p_secret: internalSecret,
    p_tenant_id: admin.tenant_id,
  });
  const historico = (historicoData ?? []) as { remetente: "admin" | "bot"; conteudo: string }[];

  let resposta: string;
  try {
    const resultado = await gerarRespostaAdmin(
      { tenantId: admin.tenant_id, tenantNome: admin.tenant_nome, upsellTemplateNome: admin.upsell_template_nome },
      internalSecret,
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      creds,
      historico,
    );
    resposta = resultado.resposta;
  } catch (err) {
    console.error("[whatsapp webhook][admin] falha na IA admin", err);
    resposta = "Deu ruim aqui pra processar seu comando — tenta de novo em instantinho.";
  }

  await supabase.rpc("admin_registrar_mensagem", {
    p_secret: internalSecret,
    p_tenant_id: admin.tenant_id,
    p_remetente: "bot",
    p_conteudo: resposta,
  });
  await enviar(resposta);
}

/** Tempo para o cliente terminar de digitar antes de o robô responder. */
const ESPERA_MENSAGENS_SEGUIDAS_MS = 3000;

async function chegouMensagemNova(supabase: SupabaseClient, internalSecret: string, conversationId: string, waMessageId: string | null, esperaMs = ESPERA_MENSAGENS_SEGUIDAS_MS) {
  if (!waMessageId) return false;
  if (esperaMs > 0) await new Promise((r) => setTimeout(r, esperaMs));
  const { data, error } = await supabase.rpc("ia_chegou_mensagem_nova", {
    p_secret: internalSecret,
    p_conversation_id: conversationId,
    p_wa_message_id: waMessageId,
  });
  if (error) {
    // Na dúvida, responde (melhor repetir do que deixar o cliente sem resposta).
    console.error("[whatsapp webhook] falha ao checar mensagens seguidas", error);
    return false;
  }
  return data === true;
}

async function processarMensagem(params: {
  supabaseUrl: string;
  anonKey: string;
  internalSecret: string;
  phoneNumberId: string;
  waId: string;
  waMessageId: string | null;
  contactName: string | null;
  content: string;
  botaoId: string | null;
  midia: { id: string; mimeType: string; tipo: "image" | "audio" } | null;
  somenteAviso: boolean;
}) {
  const { supabaseUrl, anonKey, internalSecret, phoneNumberId, waId, waMessageId, contactName, botaoId, midia } =
    params;
  let content = params.content;
  const supabase = createClient(supabaseUrl, anonKey);

  // Áudio/imagem precisam do token do tenant ANTES de decidir o texto a
  // logar (transcrição vira o próprio "content"; imagem some armazenada
  // como base64 à parte, só passada direto pra IA, nunca gravada na
  // tabela messages — ficaria enorme).
  let imagemAnexada: { base64: string; mediaType: string } | undefined;
  if (midia) {
    const { data: token } = await supabase.rpc("whatsapp_token_para_numero", {
      p_secret: internalSecret,
      p_phone_number_id: phoneNumberId,
    });
    if (typeof token === "string" && token) {
      try {
        const arquivo = await baixarMidiaWhatsApp(midia.id, token);
        if (midia.tipo === "image") {
          imagemAnexada = { base64: arquivo.base64, mediaType: arquivo.mimeType };
        } else {
          const transcricao = await transcreverAudio(arquivo.base64, arquivo.mimeType);
          content = transcricao ?? "";
        }
      } catch (err) {
        console.error("[whatsapp webhook] falha ao baixar/processar mídia", err);
      }
    }
    // Sem transcrição (sem provedor configurado, ou falhou o download) —
    // segue um texto sintético pela IA em vez de mandar mensagem vazia;
    // o system prompt sabe reconhecer isso e pedir pro cliente escrever.
    if (midia.tipo === "audio" && !content) {
      content = "[Cliente mandou um áudio, mas não consegui converter pra texto ainda]";
    }
  }

  // Verifica ANTES de tudo se quem mandou é o número admin cadastrado —
  // nesse caso nunca cria contato/conversa de CRM, vai direto pro canal
  // de comandos.
  const { data: adminData } = await supabase.rpc("admin_identificar", {
    p_secret: internalSecret,
    p_phone_number_id: phoneNumberId,
    p_wa_id: waId,
  });
  // Arquivo mandado por um número de administrador não é comando: ignora, como antes.
  if (params.somenteAviso && (adminData as { eh_admin?: boolean } | null)?.eh_admin) return;
  // O pedido de acesso da IVVA BLACK segue como cliente, mesmo vindo de um número de administrador (dá para testar).
  if ((adminData as { eh_admin?: boolean } | null)?.eh_admin && !pediuAcessoBlack(content)) {
    await processarMensagemAdmin({
      supabase,
      internalSecret,
      admin: adminData as AdminIdentificado,
      phoneNumberId,
      waId,
      content,
    });
    return;
  }

  const { data, error } = await supabase.rpc("handle_inbound_whatsapp_message", {
    p_secret: internalSecret,
    p_phone_number_id: phoneNumberId,
    p_wa_id: waId,
    p_wa_message_id: waMessageId,
    p_contact_name: contactName,
    p_content: content,
  });

  if (error) {
    console.error("[whatsapp webhook] erro no handle_inbound_whatsapp_message", error);
    return;
  }

  const resultado = data as ResultadoInbound;

  if (resultado?.erro) {
    // "tenant_nao_encontrado": número não está conectado a nenhum negócio —
    // "ja_processada": reentrega da Meta pro mesmo evento (idempotência).
    return;
  }

  // Só registra o aviso na conversa; o robô não responde a esses arquivos.
  if (params.somenteAviso) return;

  // Opt-out determinístico: registra no banco e confirma ao cliente, sem passar pela IA.
  if (PEDIDO_DE_PARAR.test(content.trim())) {
    const { error: optErr } = await supabase.rpc("whatsapp_definir_opt_out", {
      p_secret: internalSecret,
      p_contact_id: resultado.contact_id,
      p_aceita: false,
    });
    if (!optErr) {
      await enviarRespostaEregistrar({
        supabase,
        internalSecret,
        creds: { phoneNumberId: resultado.whatsapp_phone_number_id, token: resultado.whatsapp_access_token },
        waId,
        resposta: "Tudo bem! Você não vai mais receber mensagens automáticas nem campanhas da gente. Se precisar de algo, é só chamar por aqui. 🙂",
        resultado,
      });
      return;
    }
    console.error("[whatsapp webhook] falha ao registrar opt-out", optErr);
  }

  // IVVA BLACK: link do cadastro na hora, mesmo que a conversa esteja com uma pessoa.
  if (ehNumeroDaIvva(resultado.tenant_id) && pediuAcessoBlack(content)) {
    await enviarRespostaEregistrar({
      supabase,
      internalSecret,
      creds: { phoneNumberId: resultado.whatsapp_phone_number_id, token: resultado.whatsapp_access_token },
      waId,
      resposta: respostaAcessoBlack(resultado.contact_nome),
      resultado,
    });
    return;
  }

  // Conversa já está com um humano — a IA não responde, o dono/equipe
  // responde manualmente pelo /conversas.
  // Horário do robô definido pelo dono: fora dele, a conversa fica com a equipe (com um aviso opcional).
  const { data: horario } = await supabase.rpc("robo_regra_horario", { p_secret: internalSecret, p_conversation_id: resultado.conversation_id });
  if (horario?.atende === false) {
    if (horario.aviso) {
      try {
        await sendWhatsAppText({ phoneNumberId: resultado.whatsapp_phone_number_id, token: resultado.whatsapp_access_token }, resultado.contact_telefone, horario.aviso);
      } catch (err) {
        console.error("[webhook] falha ao enviar o aviso de fora do horário", err);
      }
    }
    return;
  }
  if (horario?.voltou) resultado.conversation_status = "bot";

  // Exceção: a regra do dono devolve ao robô depois de um tempo sem resposta da equipe.
  // Segunda exceção: o próprio robô chamou a equipe e ninguém respondeu ainda. Ele continua tirando
  // dúvidas e a conversa segue marcada em "Precisam de você".
  let aguardandoEquipe = false;
  if (resultado.conversation_status !== "bot") {
    const { data: voltou } = await supabase.rpc("robo_regra_retorno", { p_secret: internalSecret, p_conversation_id: resultado.conversation_id });
    if (voltou !== true) {
      const { data: esperando } = await supabase.rpc("robo_espera_equipe", { p_secret: internalSecret, p_conversation_id: resultado.conversation_id });
      if (esperando !== true) return;
      aguardandoEquipe = true;
    }
  }

  const creds = { phoneNumberId: resultado.whatsapp_phone_number_id, token: resultado.whatsapp_access_token };

  // O robô perguntou "posso encerrar nossa conversa?" (relógio de 1 h do atendimento humano).
  // Cliente confirmou -> encerra com um agradecimento. Qualquer outra coisa -> a conversa segue
  // normalmente pela IA (novo assunto, dúvida, pedido de ajuda de humano...).
  const { data: respEnc } = await supabase.rpc("robo_humano_resposta_cliente", {
    p_secret: internalSecret,
    p_conversation_id: resultado.conversation_id,
    p_confirma: ehConfirmacaoEncerramento(content),
  });
  const enc = respEnc as { pendente?: boolean; confirma?: boolean } | null;
  if (enc?.pendente && enc.confirma) {
    const texto = textoEncerradaPeloCliente(resultado.contact_nome, await estiloDoTenant(supabase, internalSecret, resultado.tenant_id));
    let waIdEnc: string | null = null;
    try {
      const r = await sendWhatsAppText(creds, waId, texto);
      waIdEnc = r?.messages?.[0]?.id ?? null;
    } catch (err) {
      console.error("[whatsapp webhook] falha ao agradecer o encerramento", err);
    }
    await supabase.rpc("robo_humano_aplicar", {
      p_secret: internalSecret,
      p_conversation_id: resultado.conversation_id,
      p_acao: "confirmar_encerrar",
      p_dados: { texto, wa_message_id: waIdEnc },
    });
    return;
  }

  // Atalho determinístico pro botão "Confirmar" do lembrete (cron de
  // lembretes) — não precisa passar pela IA, é só marcar e responder.
  if (botaoId?.startsWith("confirmar:")) {
    const appointmentId = botaoId.slice("confirmar:".length);
    const { data: confirmData } = await supabase.rpc("confirmar_agendamento", {
      p_secret: internalSecret,
      p_appointment_id: appointmentId,
      p_telefone: waId,
    });
    const ok = Boolean((confirmData as { ok?: boolean } | null)?.ok);
    const resposta = ok
      ? "Prontinho, confirmado! Te esperamos ✅"
      : "Não achei esse agendamento aqui — me chama que eu vejo com a equipe.";
    await enviarRespostaEregistrar({ supabase, internalSecret, creds, waId, resposta, resultado });
    return;
  }
  // "Preciso remarcar" cai direto no fluxo normal da IA (ela já sabe
  // remarcar), então não precisa de atalho — só segue pro código abaixo.

  // Cliente que manda várias mensagens seguidas ("Oi" + "Boa noite" + a pergunta) recebe UMA resposta completa:
  // espera ele terminar de digitar; se chegou outra mensagem nesse tempo, quem responde é a mais recente,
  // que já enxerga todas no histórico. Vale para todos os negócios.
  // Enquanto espera, já busca o que a IA vai precisar (horário, empresa, cadastro, modo sugerir), tudo ao mesmo tempo.
  // Só com o robô respondendo direto (fora do modo "sugerir e aprovar") o cliente vê "digitando…" na hora.
  const contextoIA = Promise.all([
    supabase.rpc("ia_horario_texto", { p_secret: internalSecret, p_tenant_id: resultado.tenant_id }),
    supabase.rpc("ia_usa_empresa", { p_secret: internalSecret, p_tenant_id: resultado.tenant_id }),
    supabase.rpc("ia_regras_cadastro", { p_secret: internalSecret, p_tenant_id: resultado.tenant_id, p_contact_id: resultado.contact_id }),
  ]);
  const { data: modoSugerir } = await supabase.rpc("bot_modo_sugerir", { p_secret: internalSecret, p_tenant_id: resultado.tenant_id });
  if (waMessageId && modoSugerir !== true) {
    void mostrarDigitando({ phoneNumberId: resultado.whatsapp_phone_number_id, token: resultado.whatsapp_access_token }, waMessageId);
  }
  if (await chegouMensagemNova(supabase, internalSecret, resultado.conversation_id, waMessageId)) return;

  // Limite mensal de conversas da IA deste negócio (por plano). Só chega aqui o que
  // realmente vai gastar IA: opt-out, botão de confirmar e conversa com humano ficam de fora.
  // Acabou (ou conversa longa demais): não chama a IA, passa a conversa para a equipe do
  // negócio e avisa o cliente final com uma mensagem neutra (nunca fala de plano ou limite).
  // O dono é avisado no painel (80%/90%/100%) e já vê o pagamento de crédito pronto.
  const uso = await consumirConversaIA(supabase, internalSecret, resultado.tenant_id, resultado.contact_id);
  if (uso.nivelAvisoNovo > 0) {
    console.log(`[whatsapp webhook] tenant ${resultado.tenant_id} chegou a ${uso.nivelAvisoNovo}% das conversas da IA no mês`);
  }
  if (!uso.permitido) {
    // A equipe já foi chamada e o cliente já foi avisado: não repete o aviso.
    if (aguardandoEquipe) return;
    const motivoHandoff =
      uso.motivo === "teste_encerrado"
        ? "Período grátis encerrado: cadastre o cartão em Minha assinatura para a IA voltar a atender"
        : uso.motivo === "limite_respostas_conversa"
        ? "Conversa muito longa: a IA passou o atendimento para a equipe"
        : "Conversas da IA do mês esgotadas: compre créditos em Conta para a IA voltar a atender";
    await supabase.rpc("ia_solicitar_handoff", {
      p_secret: internalSecret,
      p_conversation_id: resultado.conversation_id,
      p_tenant_id: resultado.tenant_id,
      p_motivo: motivoHandoff,
    });
    await enviarRespostaEregistrar({
      supabase,
      internalSecret,
      creds,
      waId,
      resposta: "Recebi sua mensagem! Já avisei a equipe e logo alguém te responde por aqui. 🙂",
      resultado,
    });
    return;
  }

  const [{ data: horarioTexto }, { data: usaEmpresa }, { data: cadastro }] = await contextoIA;

  const ctx: ContextoConversa = {
    tenantId: resultado.tenant_id,
    tenantNome: resultado.tenant_nome,
    identidadeAssistente: resultado.identidade_assistente,
    conversationId: resultado.conversation_id,
    contactId: resultado.contact_id,
    contactNome: resultado.contact_nome,
    contactIsNovo: resultado.contact_is_novo,
    contactComoConheceu: resultado.contact_como_conheceu ?? null,
    usaEmpresa: usaEmpresa === true,
    coletarNome: cadastro?.nome ?? true,
    coletarOrigem: cadastro?.origem ?? true,
    pedirEmail: Boolean(cadastro?.email) && !resultado.contact_email,
    pedirInstagram: Boolean(cadastro?.instagram) && !cadastro?.tem_instagram,
    historico: resultado.historico,
    profissionais: resultado.profissionais ?? [],
    horarioAbertura: resultado.horario_abertura,
    horarioFechamento: resultado.horario_fechamento,
    horarioTexto: typeof horarioTexto === "string" ? horarioTexto : null,
    indicacaoRecompensaAtiva: resultado.indicacao_recompensa_ativo,
    indicacaoRecompensaTexto: resultado.indicacao_recompensa_texto,
    historicoAntigoResumo: resultado.historico_antigo_resumo,
    lugarDoCliente: lugarPeloNumero(waId),
    aguardandoEquipe,
  };

  let resposta: string;
  let opcoesHorario: ResultadoIA["opcoesHorario"];
  let midias: ResultadoIA["midias"];
  let iaRespondeu = false;
  // Fonte da resposta (itens da base ligados à pergunta): busca AO MESMO TEMPO que a IA pensa, para não atrasar o envio.
  const ultimaDoCliente = [...resultado.historico].reverse().find((m) => m.remetente === "contato")?.conteudo ?? "";
  const fontesPromise = buscarFontesDaResposta({ url: supabaseUrl, anon: anonKey, secret: internalSecret, tenantId: resultado.tenant_id, pergunta: ultimaDoCliente }).catch(
    () => [] as Awaited<ReturnType<typeof buscarFontesDaResposta>>,
  );
  try {
    const resultadoIA = await gerarRespostaWhatsApp(ctx, internalSecret, supabaseUrl, anonKey, imagemAnexada);
    resposta = resultadoIA.resposta;
    opcoesHorario = resultadoIA.opcoesHorario;
    midias = resultadoIA.midias;
    iaRespondeu = true;

    // O cliente escreveu de novo enquanto a IA pensava: esta resposta ficou velha e quem responde é a
    // mensagem mais recente, já com tudo no histórico. Não descarta se o robô fez alguma ação, nem se
    // esta mensagem tinha imagem (a próxima resposta não a enxergaria).
    if (!resultadoIA.executouAcao && !imagemAnexada && (await chegouMensagemNova(supabase, internalSecret, resultado.conversation_id, waMessageId, 0))) {
      return;
    }

    // Ofereceu horário e o cliente ainda não confirmou — guarda pra
    // recuperação de conversa esfriada tentar retomar depois (ver cron
    // de pós-venda). Aguarda (função serverless pode ser encerrada assim
    // que a resposta volta), mas falha aqui não pode travar o envio.
    if (resultadoIA.propostaPendente) {
      const { error } = await supabase.rpc("ia_marcar_proposta_pendente", {
        p_secret: internalSecret,
        p_conversation_id: resultado.conversation_id,
        p_tenant_id: resultado.tenant_id,
        p_pendente: true,
        p_resumo: resposta.slice(0, 300),
      });
      if (error) console.error("[whatsapp webhook] falha ao marcar proposta pendente", error);
    }
  } catch (err) {
    console.error("[whatsapp webhook] falha na IA — caindo pra handoff automático", err);
    if (aguardandoEquipe) return;
    resposta = "Peço desculpa, tive um probleminha aqui. Já chamei alguém da equipe pra te ajudar.";
    await supabase.rpc("ia_solicitar_handoff", {
      p_secret: internalSecret,
      p_conversation_id: resultado.conversation_id,
      p_tenant_id: resultado.tenant_id,
      p_motivo: "Falha técnica ao gerar resposta da IA",
    });
  }

  // Fonte da resposta (itens da base ligados à pergunta). Só quando a IA respondeu de fato; falha não trava o envio.
  const fontes = resposta.startsWith("Peço desculpa, tive um probleminha") ? [] : await fontesPromise;

  // Modo "sugerir e aprovar": o texto vira rascunho para o dono aprovar na conversa; nada sai para o cliente agora.
  // (Agendar e cancelar o robô já fez acima; o que passa por aprovação é a mensagem.)
  if (iaRespondeu) {
    if (modoSugerir === true) {
      const { error } = await supabase.rpc("rascunho_registrar", {
        p_secret: internalSecret,
        p_conversation_id: resultado.conversation_id,
        p_conteudo: resposta,
        p_fontes: fontes.length > 0 ? fontes : null,
      });
      if (!error) {
        await sincronizarGoogleAgenda(resultado.tenant_id);
        return;
      }
      console.error("[whatsapp webhook] falha ao guardar rascunho — enviando direto", error);
    }
  }

  // Decide se essa resposta sai em áudio — recurso do plano Profissional+,
  // opt-in do dono, e só depois de 2+ mensagens de voz seguidas do
  // cliente (evita trocar pra áudio por causa de um áudio avulso).
  let viaAudio = false;
  try {
    const { data: deveAudio } = await supabase.rpc("avaliar_resposta_por_audio", {
      p_secret: internalSecret,
      p_conversation_id: resultado.conversation_id,
      p_tenant_id: resultado.tenant_id,
      p_foi_audio: midia?.tipo === "audio",
    });
    viaAudio = Boolean(deveAudio);
  } catch (err) {
    console.error("[whatsapp webhook] falha ao avaliar resposta por áudio", err);
  }

  // Antes, uma falha de envio aqui sumia sem ninguém saber — cliente sem
  // resposta, dono sem aviso. Isso é tratado dentro de enviarRespostaEregistrar.
  await enviarRespostaEregistrar({
    supabase,
    internalSecret,
    creds,
    waId,
    resposta,
    resultado,
    opcoesHorario,
    viaAudio,
    fontes,
    midias,
  });

  // Agendou, remarcou ou cancelou nesta conversa? Leva para a Google Agenda do dono (sem efeito se ele não ligou).
  await sincronizarGoogleAgenda(resultado.tenant_id);
}

const GRAPH_API_VERSION = "v22.0";

// Credenciais são por tenant (tabela whatsapp_accounts), nunca mais
// globais — cada negócio tem seu próprio número e token.
export type WhatsAppCreds = { phoneNumberId: string; token: string };

// Baixa uma mídia recebida (áudio, imagem) — a Meta manda só o ID no
// webhook, o conteúdo em si precisa de 2 passos: pega a URL temporária,
// depois baixa de lá (a URL sozinha não funciona sem o token de novo).
export async function baixarMidiaWhatsApp(
  mediaId: string,
  token: string,
): Promise<{ base64: string; mimeType: string }> {
  const resInfo = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const info = await resInfo.json();
  if (!resInfo.ok || !info?.url) {
    throw new Error(info?.error?.message ?? "Falha ao obter URL da mídia do WhatsApp");
  }

  const resArquivo = await fetch(info.url, { headers: { Authorization: `Bearer ${token}` } });
  if (!resArquivo.ok) {
    throw new Error("Falha ao baixar mídia do WhatsApp");
  }
  const buffer = Buffer.from(await resArquivo.arrayBuffer());

  return { base64: buffer.toString("base64"), mimeType: info.mime_type ?? "application/octet-stream" };
}

// Envia uma mensagem de template via WhatsApp Cloud API. Usado pra primeiro
// contato (fora da janela de 24h) — respostas dentro da janela podem usar
// mensagem de texto livre.
export async function sendWhatsAppTemplate(
  creds: WhatsAppCreds,
  to: string,
  templateName: string,
  languageCode = "en_US",
  /** Variáveis do modelo, ex.: [{ type: "body", parameters: [{ type: "text", text: "Maria" }] }] */
  components?: unknown[],
) {
  const { phoneNumberId, token } = creds;

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: languageCode },
          ...(components && components.length > 0 ? { components } : {}),
        },
      }),
    },
  );

  const data = await res.json();
  if (!res.ok) {
    // Guarda o código da Meta para quem chamou separar erro de CONTA (token) de erro de DESTINATÁRIO.
    const err = new Error(data?.error?.message ?? "Falha ao enviar WhatsApp") as Error & { code?: number };
    err.code = typeof data?.error?.code === "number" ? data.error.code : undefined;
    throw err;
  }
  return data;
}

/**
 * true quando a falha é da CONTA/TOKEN (e não de um destinatário específico). Códigos da Meta:
 * 190 = token inválido/expirado, 10 e 200-299 = permissão. Erro de destinatário (ex.: 131030, número
 * fora da lista do número de teste) não deve marcar a conexão inteira como "erro".
 */
export function erroDeContaWhatsApp(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "number" && (code === 190 || code === 10 || (code >= 200 && code <= 299));
}

// Mensagem de texto livre — só funciona dentro da janela de 24h desde a
// última mensagem do cliente (regra da própria Meta). Usada quando um
// humano assume a conversa.
/**
 * Marca a mensagem do cliente como lida e mostra "digitando…" no WhatsApp dele (some sozinho quando a
 * resposta chega ou depois de ~25 s). Nunca trava o atendimento: qualquer falha é ignorada.
 */
export async function mostrarDigitando(creds: WhatsAppCreds, messageId: string) {
  try {
    await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
        typing_indicator: { type: "text" },
      }),
    });
  } catch {}
}

export async function sendWhatsAppText(
  creds: WhatsAppCreds,
  to: string,
  text: string,
) {
  const { phoneNumberId, token } = creds;

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body: text },
      }),
    },
  );

  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.message ?? "Falha ao enviar WhatsApp") as Error & { code?: number };
    err.code = typeof data?.error?.code === "number" ? data.error.code : undefined;
    throw err;
  }
  return data;
}

// Manda a resposta do robô como mensagem de voz (não texto). Precisa de
// 2 passos na API da Meta: sobe o áudio pra virar um media id, depois
// manda a mensagem apontando pra esse id — não dá pra mandar o arquivo
// direto no /messages.
export async function sendWhatsAppAudio(
  creds: WhatsAppCreds,
  to: string,
  audioBase64: string,
  mimeType: string,
) {
  const { phoneNumberId, token } = creds;

  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append(
    "file",
    new Blob([Buffer.from(audioBase64, "base64")], { type: mimeType }),
    "resposta.ogg",
  );

  const uploadRes = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/media`,
    { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form },
  );
  const uploadData = await uploadRes.json();
  if (!uploadRes.ok || !uploadData?.id) {
    throw new Error(uploadData?.error?.message ?? "Falha ao subir áudio pro WhatsApp");
  }

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "audio",
        audio: { id: uploadData.id },
      }),
    },
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message ?? "Falha ao enviar áudio no WhatsApp");
  }
  return data;
}

// Foto ou vídeo por link público (a Meta baixa o arquivo). Só dentro da janela de 24h, como o texto.
export async function sendWhatsAppMedia(
  creds: WhatsAppCreds,
  to: string,
  tipo: "foto" | "video",
  link: string,
  legenda?: string,
) {
  const { phoneNumberId, token } = creds;
  const campo = tipo === "foto" ? "image" : "video";
  const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: campo,
      [campo]: { link, ...(legenda ? { caption: legenda.slice(0, 1024) } : {}) },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "Falha ao enviar mídia no WhatsApp");
  return data as { messages?: { id?: string }[] };
}

// Lista interativa (até 10 linhas, cada uma clicável) — usada pra oferecer
// horários de agenda sem o cliente ter que digitar. O `id` de cada linha
// volta no webhook (interactive.list_reply.id) quando a pessoa escolhe.
export async function sendWhatsAppInteractiveList(
  creds: WhatsAppCreds,
  to: string,
  bodyText: string,
  buttonText: string,
  rows: { id: string; title: string; description?: string }[],
) {
  const { phoneNumberId, token } = creds;

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "interactive",
        interactive: {
          type: "list",
          body: { text: bodyText },
          action: {
            button: buttonText.slice(0, 20),
            sections: [
              {
                rows: rows.slice(0, 10).map((r) => ({
                  id: r.id,
                  title: r.title.slice(0, 24),
                  ...(r.description ? { description: r.description.slice(0, 72) } : {}),
                })),
              },
            ],
          },
        },
      }),
    },
  );

  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.message ?? "Falha ao enviar lista interativa do WhatsApp") as Error & { code?: number };
    err.code = typeof data?.error?.code === "number" ? data.error.code : undefined;
    throw err;
  }
  return data;
}

// Até 3 botões de resposta rápida — usado pro lembrete de confirmação
// ("Confirmar" / "Preciso remarcar"). O `id` de cada botão volta no
// webhook (interactive.button_reply.id).
export async function sendWhatsAppInteractiveButtons(
  creds: WhatsAppCreds,
  to: string,
  bodyText: string,
  buttons: { id: string; title: string }[],
) {
  const { phoneNumberId, token } = creds;

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: bodyText },
          action: {
            buttons: buttons.slice(0, 3).map((b) => ({
              type: "reply",
              reply: { id: b.id, title: b.title.slice(0, 20) },
            })),
          },
        },
      }),
    },
  );

  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.message ?? "Falha ao enviar botões interativos do WhatsApp") as Error & { code?: number };
    err.code = typeof data?.error?.code === "number" ? data.error.code : undefined;
    throw err;
  }
  return data;
}

// ---------- Modelos de mensagem (templates) ----------
// Criar e consultar modelos é feito na CONTA do WhatsApp Business (WABA), não no número.
// A Meta analisa cada modelo antes de liberar o envio.

export type CategoriaModelo = "MARKETING" | "UTILITY";
export type SituacaoModelo = { nome: string; idioma: string; status: string; categoria: string | null; motivo: string | null };

export async function criarModeloWhatsApp(
  wabaId: string,
  token: string,
  modelo: { nome: string; idioma: string; categoria: CategoriaModelo; corpo: string; exemploNome?: string },
): Promise<{ id: string | null; status: string }> {
  const usaVariavel = /\{\{1\}\}/.test(modelo.corpo);
  const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${wabaId}/message_templates`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: modelo.nome,
      language: modelo.idioma,
      category: modelo.categoria,
      components: [
        {
          type: "BODY",
          text: modelo.corpo,
          // A Meta exige um exemplo para cada variável do texto.
          ...(usaVariavel ? { example: { body_text: [[modelo.exemploNome || "Maria"]] } } : {}),
        },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.error_user_msg ?? data?.error?.message ?? "Falha ao criar o modelo na Meta") as Error & { code?: number };
    err.code = typeof data?.error?.code === "number" ? data.error.code : undefined;
    throw err;
  }
  return { id: data?.id ?? null, status: String(data?.status ?? "PENDING") };
}

export async function consultarModeloWhatsApp(wabaId: string, token: string, nome: string): Promise<SituacaoModelo[]> {
  const url = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${wabaId}/message_templates`);
  url.searchParams.set("name", nome);
  url.searchParams.set("fields", "name,language,status,category,rejected_reason");
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "Falha ao consultar o modelo na Meta");
  type Linha = { name: string; language: string; status: string; category?: string; rejected_reason?: string };
  return ((data?.data ?? []) as Linha[])
    .filter((m) => m.name === nome)
    .map((m) => ({
      nome: m.name,
      idioma: m.language,
      status: m.status,
      categoria: m.category ?? null,
      motivo: m.rejected_reason && m.rejected_reason !== "NONE" ? m.rejected_reason : null,
    }));
}

// ---------- Saúde do número ----------
export type SaudeNumero = { qualidade: string | null; limite: string | null; nomeStatus: string | null };

/** Consulta a nota de qualidade e o limite diário do número direto na Meta. Devolve null se a consulta falhar. */
export async function consultarSaudeNumero(phoneNumberId: string, token: string): Promise<SaudeNumero | null> {
  try {
    const url = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}`);
    url.searchParams.set("fields", "quality_rating,messaging_limit_tier,name_status");
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const data = await res.json();
    if (!res.ok) return null;
    return {
      qualidade: data?.quality_rating ?? null,
      limite: data?.messaging_limit_tier ?? null,
      nomeStatus: data?.name_status ?? null,
    };
  } catch {
    return null;
  }
}

// Arquivo enviado pela equipe (foto, vídeo ou documento) por link temporário. Só dentro da janela de 24h.
export async function sendWhatsAppArquivo(
  creds: WhatsAppCreds,
  to: string,
  tipo: "foto" | "video" | "documento",
  link: string,
  opcoes: { legenda?: string; nome?: string } = {},
) {
  const { phoneNumberId, token } = creds;
  const campo = tipo === "foto" ? "image" : tipo === "video" ? "video" : "document";
  const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`, {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: campo,
      [campo]: {
        link,
        ...(opcoes.legenda ? { caption: opcoes.legenda.slice(0, 1024) } : {}),
        ...(campo === "document" && opcoes.nome ? { filename: opcoes.nome } : {}),
      },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "Falha ao enviar o arquivo no WhatsApp");
  return data as { messages?: { id?: string }[] };
}

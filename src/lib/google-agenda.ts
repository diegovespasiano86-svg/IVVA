// Google Agenda: cada agendamento da ivva (robô ou manual) vira um evento na agenda do dono.
// OAuth direto na API do Google (sem SDK). O token de renovação fica criptografado no banco
// (chave derivada do segredo do cliente Google) e só as funções com segredo enxergam.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
export const ESCOPO = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email";

export function googleConfigurado() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function urlRetorno() {
  return `${process.env.NEXT_PUBLIC_APP_URL ?? "https://app.ivva.app.br"}/api/google-agenda/callback`;
}

const chave = () => createHash("sha256").update(`ivva-google:${process.env.GOOGLE_CLIENT_SECRET ?? ""}`).digest();

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const enc = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}

export function decifrar(valor: string): string {
  const [iv, tag, enc] = valor.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", chave(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

/** "state" assinado: amarra o retorno do Google ao usuário que clicou em Conectar (vale 10 min). */
export function assinarState(userId: string): string {
  const corpo = `${userId}.${Date.now()}`;
  const mac = createHmac("sha256", chave()).update(corpo).digest("hex").slice(0, 32);
  return `${corpo}.${mac}`;
}

export function lerState(state: string): string | null {
  const [userId, ts, mac] = state.split(".");
  if (!userId || !ts || !mac) return null;
  const esperado = createHmac("sha256", chave()).update(`${userId}.${ts}`).digest("hex").slice(0, 32);
  if (esperado !== mac || Date.now() - Number(ts) > 10 * 60 * 1000) return null;
  return userId;
}

export function urlAutorizacao(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: urlRetorno(),
    response_type: "code",
    scope: ESCOPO,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${AUTH}?${p}`;
}

export async function trocarCodigo(code: string): Promise<{ refresh_token?: string; access_token: string; scope?: string }> {
  const r = await fetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: urlRetorno(),
      grant_type: "authorization_code",
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description ?? j.error ?? "Falha ao conectar com o Google");
  return j;
}

async function tokenDeAcesso(refresh: string): Promise<string> {
  const r = await fetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refresh,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      grant_type: "refresh_token",
    }),
  });
  const j = await r.json();
  if (!r.ok) {
    const e = new Error(j.error_description ?? j.error ?? "Falha ao renovar acesso") as Error & { revogado?: boolean };
    e.revogado = j.error === "invalid_grant";
    throw e;
  }
  return j.access_token as string;
}

export async function emailDoGoogle(accessToken: string): Promise<string | null> {
  const r = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { authorization: `Bearer ${accessToken}` } });
  if (!r.ok) return null;
  return ((await r.json()) as { email?: string }).email ?? null;
}

type Pendencia = {
  appointment_id: string;
  acao: "criar" | "atualizar" | "apagar";
  event_id: string | null;
  versao: string;
  data_hora: string;
  duracao_minutos: number | null;
  servico: string | null;
  observacoes: string | null;
  contato_nome: string;
  contato_telefone: string | null;
  contato_email: string | null;
  profissional_nome: string | null;
};

function corpoEvento(p: Pendencia, convidar: boolean) {
  const ini = new Date(p.data_hora);
  const fim = new Date(ini.getTime() + (p.duracao_minutos ?? 30) * 60000);
  const detalhes = [p.servico ? `Serviço: ${p.servico}` : null, p.contato_telefone ? `Telefone: ${p.contato_telefone}` : null, p.observacoes, "Agendado pela ivva"]
    .filter(Boolean)
    .join("\n");
  return {
    summary: `${p.servico ? p.servico + " · " : ""}${p.contato_nome}`,
    description: detalhes,
    start: { dateTime: ini.toISOString() },
    end: { dateTime: fim.toISOString() },
    ...(convidar && p.contato_email ? { attendees: [{ email: p.contato_email }] } : {}),
  };
}

/** Link "Adicionar ao Google Agenda" para o cliente (não precisa de login do dono). */
export function linkAdicionarAgenda(p: { titulo: string; inicioIso: string; duracaoMin: number; detalhes?: string }): string {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ini = new Date(p.inicioIso);
  const fim = new Date(ini.getTime() + p.duracaoMin * 60000);
  const q = new URLSearchParams({ action: "TEMPLATE", text: p.titulo, dates: `${f(ini)}/${f(fim)}`, details: p.detalhes ?? "" });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/**
 * Envia para o Google tudo que mudou desde a última vez, para as agendas ligadas do negócio.
 * Nunca lança erro: uma falha aqui não pode atrapalhar o agendamento nem a resposta ao cliente.
 */
export async function sincronizarGoogleAgenda(
  tenantId: string | null,
): Promise<{ criados: number; atualizados: number; apagados: number; falhas: number; erro?: string }> {
  const total: { criados: number; atualizados: number; apagados: number; falhas: number; erro?: string } = { criados: 0, atualizados: 0, apagados: 0, falhas: 0 };
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!googleConfigurado() || !secret || !url || !anon) {
    total.erro = "Configuração do servidor incompleta (variáveis de ambiente).";
    console.error("[google-agenda] variáveis ausentes", { google: googleConfigurado(), secret: Boolean(secret), url: Boolean(url), anon: Boolean(anon) });
    return total;
  }
  const sb = createClient(url, anon);

  try {
    const { data: conexoes } = await sb.rpc("google_agenda_conexoes_ativas", { p_secret: secret, p_tenant_id: tenantId });
    for (const c of (conexoes ?? []) as { id: string; convidar_cliente: boolean; refresh_token_enc: string }[]) {
      try {
        const { data: pend } = await sb.rpc("google_agenda_pendencias", { p_secret: secret, p_conexao_id: c.id });
        const lista = (pend ?? []) as Pendencia[];
        if (lista.length === 0) continue;
        const acesso = await tokenDeAcesso(decifrar(c.refresh_token_enc));
        const h = { authorization: `Bearer ${acesso}`, "content-type": "application/json" };
        for (const p of lista) {
          if (p.acao === "apagar" && p.event_id) {
            const r = await fetch(`${API}/${p.event_id}`, { method: "DELETE", headers: h });
            if (r.ok || r.status === 404 || r.status === 410) {
              await sb.rpc("google_agenda_marcar", { p_secret: secret, p_conexao_id: c.id, p_appointment_id: p.appointment_id, p_event_id: p.event_id, p_versao: p.versao, p_apagado: true });
              total.apagados++;
            }
            continue;
          }
          const corpo = JSON.stringify(corpoEvento(p, c.convidar_cliente));
          const sendUpdates = c.convidar_cliente ? "?sendUpdates=all" : "";
          const r =
            p.acao === "atualizar" && p.event_id
              ? await fetch(`${API}/${p.event_id}${sendUpdates}`, { method: "PATCH", headers: h, body: corpo })
              : await fetch(`${API}${sendUpdates}`, { method: "POST", headers: h, body: corpo });
          if (!r.ok) {
            // Antes isso era descartado em silêncio; agora vira aviso no card e linha no log.
            const detalhe = ((await r.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? `HTTP ${r.status}`;
            console.error("[google-agenda] Google recusou o evento", p.appointment_id, r.status, detalhe);
            total.falhas++;
            total.erro = `O Google recusou o evento (${r.status}): ${detalhe}`;
            await sb.rpc("google_agenda_erro", { p_secret: secret, p_conexao_id: c.id, p_erro: total.erro, p_desativar: false });
            continue;
          }
          const ev = (await r.json()) as { id: string };
          await sb.rpc("google_agenda_marcar", { p_secret: secret, p_conexao_id: c.id, p_appointment_id: p.appointment_id, p_event_id: ev.id, p_versao: p.versao });
          if (p.acao === "criar") total.criados++;
          else total.atualizados++;
        }
      } catch (e) {
        const err = e as Error & { revogado?: boolean };
        console.error("[google-agenda] falha ao sincronizar conexão", c.id, err.message);
        total.falhas++;
        total.erro = err.revogado ? "O acesso foi removido no Google. Conecte de novo." : err.message;
        await sb.rpc("google_agenda_erro", {
          p_secret: secret,
          p_conexao_id: c.id,
          p_erro: err.revogado ? "O acesso foi removido no Google. Conecte de novo." : err.message,
          p_desativar: Boolean(err.revogado),
        });
      }
    }
  } catch (e) {
    console.error("[google-agenda] erro geral", e);
  }
  return total;
}

type EventoGoogle = {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  transparency?: string;
  eventType?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
};

/** Evento que ocupa a pessoa: fora os cancelados, "disponível", recusados, aniversários e os criados pela ivva. */
function ocupa(e: EventoGoogle) {
  return (
    e.status !== "cancelled" &&
    e.transparency !== "transparent" &&
    e.eventType !== "workingLocation" &&
    e.eventType !== "birthday" &&
    !e.description?.includes("Agendado pela ivva") &&
    !e.attendees?.some((a) => a.self && a.responseStatus === "declined")
  );
}

// Dia inteiro vem sem hora: vale da meia-noite à meia-noite no horário de Brasília.
const instante = (d?: { dateTime?: string; date?: string }) => d?.dateTime ?? (d?.date ? `${d.date}T00:00:00-03:00` : null);

/**
 * Traz do Google os compromissos de ontem até 60 dias, para quem escolheu bloquear ou mostrar.
 * Nunca lança erro. Para sozinho no prazo; quem ficou de fora vai primeiro na próxima rodada.
 */
export async function importarOcupados(tenantId: string | null, prazoMs = 15_000) {
  const total = { conexoes: 0, compromissos: 0, falhas: 0 };
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!googleConfigurado() || !secret || !url || !anon) return total;
  const sb = createClient(url, anon);
  const comeco = Date.now();
  const { data, error } = await sb.rpc("google_agenda_para_importar", { p_secret: secret, p_tenant_id: tenantId });
  if (error) console.error("[google-agenda] falha ao listar para importar", error.message);

  for (const c of (data ?? []) as { id: string; refresh_token_enc: string }[]) {
    if (Date.now() - comeco > prazoMs) break;
    try {
      const acesso = await tokenDeAcesso(decifrar(c.refresh_token_enc));
      const de = new Date(Date.now() - 24 * 3600_000);
      const ate = new Date(Date.now() + 60 * 24 * 3600_000);
      const itens: { id: string; inicio: string; fim: string; titulo: string }[] = [];
      let pagina = "";
      for (let i = 0; i < 4; i++) {
        const q = new URLSearchParams({ timeMin: de.toISOString(), timeMax: ate.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" });
        if (pagina) q.set("pageToken", pagina);
        const r = await fetch(`${API}?${q}`, { headers: { authorization: `Bearer ${acesso}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
        const j = (await r.json()) as { items?: EventoGoogle[]; nextPageToken?: string; error?: { message?: string } };
        if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
        for (const e of j.items ?? []) {
          const inicio = instante(e.start);
          const fim = instante(e.end);
          if (ocupa(e) && inicio && fim) itens.push({ id: e.id, inicio, fim, titulo: e.summary ?? "Compromisso" });
        }
        if (!j.nextPageToken) break;
        pagina = j.nextPageToken;
      }
      const { error: erroSalvar } = await sb.rpc("google_agenda_ocupados_salvar", { p_secret: secret, p_conexao_id: c.id, p_itens: itens });
      if (erroSalvar) throw new Error(erroSalvar.message);
      total.conexoes++;
      total.compromissos += itens.length;
    } catch (e) {
      const err = e as Error & { revogado?: boolean };
      total.falhas++;
      console.error("[google-agenda] falha ao importar", c.id, err.message);
      // Falha passageira não vira aviso na tela; acesso removido desliga a conexão.
      if (err.revogado) {
        await sb.rpc("google_agenda_erro", { p_secret: secret, p_conexao_id: c.id, p_erro: "O acesso foi removido no Google. Conecte de novo.", p_desativar: true });
      }
    }
  }
  return total;
}

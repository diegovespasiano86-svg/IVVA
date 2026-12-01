// Avisos no celular da equipe (Web Push). Sem as chaves no servidor, tudo isto fica desligado e nada quebra.
import { sendNotification, setVapidDetails } from "web-push";
import { createClient } from "@supabase/supabase-js";

type Destino = { endpoint: string; p256dh: string; auth: string };

export const pushDisponivel = () => Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/** Manda o aviso para todos os aparelhos da equipe do negócio. Nunca lança erro. */
export async function avisarEquipe(tenantId: string, aviso: { titulo: string; corpo: string; url?: string; tag?: string }) {
  if (!pushDisponivel()) return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!url || !anon || !secret) return;
  try {
    setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:contato@ivva.app.br", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    const supabase = createClient(url, anon);
    const { data } = await supabase.rpc("push_destinos", { p_secret: secret, p_tenant: tenantId });
    const destinos = (data ?? []) as Destino[];
    const corpo = JSON.stringify({ ...aviso, url: aviso.url ?? "/pedidos" });
    await Promise.all(
      destinos.map(async (d) => {
        try {
          await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, corpo, { TTL: 3600, urgency: "high" });
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // Aparelho que desinstalou ou revogou: sai da lista.
          if (status === 404 || status === 410) await supabase.rpc("push_remover_srv", { p_secret: secret, p_endpoint: d.endpoint });
          else console.error("[push] falha ao avisar", status);
        }
      }),
    );
  } catch (err) {
    console.error("[push] erro", err);
  }
}

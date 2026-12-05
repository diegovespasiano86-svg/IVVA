// Roda só no navegador: troca a sessão do admin pela do login "Suporte ivva" (somente leitura) de um
// cliente e, ao sair, devolve a sessão do admin. A Edge Function "ver-como" confere se é admin.
import { createClient } from "@/lib/supabase/client";

const CHAVE = "ivva:sessao-admin";

export async function entrarComoCliente(tenant: string): Promise<string | null> {
  const sb = createClient();
  const { data: atual } = await sb.auth.getSession();
  if (!atual.session) return "Entre de novo no painel.";
  const { data, error } = await sb.functions.invoke<{ token_hash?: string; nome?: string; erro?: string }>("ver-como", { body: { tenant } });
  if (error || !data?.token_hash) return data?.erro ?? "Não consegui abrir a conta do cliente. Tente de novo.";
  localStorage.setItem(CHAVE, JSON.stringify({ access_token: atual.session.access_token, refresh_token: atual.session.refresh_token }));
  const { error: erroEntrada } = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: "email" });
  if (erroEntrada) {
    localStorage.removeItem(CHAVE);
    await sb.auth.setSession({ access_token: atual.session.access_token, refresh_token: atual.session.refresh_token });
    return "Não consegui abrir a conta do cliente. Tente de novo.";
  }
  window.location.href = "/dashboard";
  return null;
}

export async function sairDoVerComo(): Promise<void> {
  const sb = createClient();
  const salvo = localStorage.getItem(CHAVE);
  localStorage.removeItem(CHAVE);
  await sb.auth.signOut({ scope: "local" });
  if (salvo) {
    try {
      const s = JSON.parse(salvo) as { access_token: string; refresh_token: string };
      const { error } = await sb.auth.setSession(s);
      if (!error) {
        window.location.href = "/admin";
        return;
      }
    } catch {
      /* sessão guardada inválida: entra de novo */
    }
  }
  window.location.href = "/login";
}

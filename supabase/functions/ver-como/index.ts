// Edge Function "ver-como": abre a conta de um cliente em modo SOMENTE LEITURA para o admin da plataforma.
// Só atende quem é users.is_platform_admin. Cria (uma vez por cliente) o login escondido "Suporte ivva"
// (users.somente_leitura = true) e devolve um link de entrada de uso único (token_hash) para o app.
// O banco garante a leitura: migration 20261205_ver_como_cliente.sql.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Quem está pedindo?
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quem } = await admin.auth.getUser(jwt);
  if (!quem?.user) return resposta({ erro: "Entre de novo no painel." }, 401);
  const { data: perfil } = await admin.from("users").select("is_platform_admin, somente_leitura").eq("id", quem.user.id).maybeSingle();
  if (!perfil?.is_platform_admin || perfil.somente_leitura) return resposta({ erro: "Só o admin da plataforma pode usar." }, 403);

  let tenant = "";
  try {
    tenant = String((await req.json())?.tenant ?? "");
  } catch { /* corpo inválido */ }
  if (!UUID.test(tenant)) return resposta({ erro: "Cliente inválido." }, 400);

  const { data: negocio } = await admin.from("tenants").select("id, nome").eq("id", tenant).maybeSingle();
  if (!negocio) return resposta({ erro: "Cliente não encontrado." }, 404);

  // Login de suporte deste cliente (cria na primeira vez). O domínio não recebe e-mail.
  const email = `vercomo-${negocio.id}@suporte.ivva.app.br`;
  const { data: existente } = await admin.from("users").select("id").eq("tenant_id", negocio.id).eq("somente_leitura", true).maybeSingle();
  if (!existente) {
    let id: string | null = null;
    const criado = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      password: crypto.randomUUID() + crypto.randomUUID(),
      app_metadata: { ver_como: true },
      user_metadata: { nome: "Suporte ivva" },
    });
    id = criado.data.user?.id ?? null;
    if (!id) {
      // já existia no auth (tentativa anterior que parou no meio)
      const { data: achado } = await admin.rpc("ver_como_auth_id", { p_email: email });
      id = (achado as string | null) ?? null;
    }
    if (!id) return resposta({ erro: "Não consegui preparar o acesso de suporte." }, 500);
    const perfilSuporte = await admin.from("users").insert({
      id,
      tenant_id: negocio.id,
      nome: "Suporte ivva (somente leitura)",
      email,
      role: "dono",
      somente_leitura: true,
    });
    if (perfilSuporte.error) return resposta({ erro: "Não consegui preparar o acesso de suporte." }, 500);
  }

  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (!tokenHash) return resposta({ erro: "Não consegui gerar a entrada. Tente de novo." }, 500);

  await admin.from("ver_como_log").insert({ admin_id: quem.user.id, tenant_id: negocio.id });
  return resposta({ token_hash: tokenHash, nome: negocio.nome });
});

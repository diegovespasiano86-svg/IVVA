import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AutoRefresh from "@/components/auto-refresh";
import Central from "./central";
import type { Painel } from "./dados";
import type { DadosCache } from "./cache-analise";
import type { Atendimento } from "./analises";
import "./painel.css";

export const metadata = { title: "Central de Controle ivva" };

// Visão gerencial de todos os negócios. Só administrador da plataforma (o banco também confere).
export default async function PainelAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("is_platform_admin").eq("id", user?.id ?? "").maybeSingle();
  if (!perfil?.is_platform_admin) redirect("/dashboard");

  const [{ data, error }, { data: cache, error: erroCache }, { data: atendimento, error: erroAtendimento }] = await Promise.all([
    supabase.rpc("admin_painel"),
    supabase.rpc("admin_cache_analise"),
    supabase.rpc("admin_atendimento"),
  ]);
  if (erroAtendimento) console.error("[admin-painel] atendimento", erroAtendimento.message);
  if (erroCache) console.error("[admin-painel] cache", erroCache.message);
  if (error || !data) {
    console.error("[admin-painel]", error?.message);
    return <div className="cc"><p className="nota">Não consegui carregar o painel agora. Atualize a página em instantes.</p></div>;
  }
  return (
    <>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;700&display=swap" />
      <AutoRefresh segundos={60} />
      <Central p={data as Painel} cache={(cache ?? []) as DadosCache[]} atendimento={(atendimento ?? []) as Atendimento[]} />
    </>
  );
}

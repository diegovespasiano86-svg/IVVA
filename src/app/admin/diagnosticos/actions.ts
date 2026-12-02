"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { emailPedirDiagnostico, enviarEmail } from "@/lib/email";
import { gerarAnaliseMensal } from "@/lib/analise-mensal";
import type { DadosEvolucao } from "@/lib/evolucao";

// Ações do painel de diagnósticos. Todas as funções do banco conferem is_platform_admin.

/** Envia ao administrador do negócio o pedido para preencher a Evolução do negócio. */
export async function pedirDiagnostico(formData: FormData) {
  const tenant = String(formData.get("tenant") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_evolucao_lista");
  if (error || !tenant) redirect("/admin/diagnosticos?envio=falhou");
  const c = (data as { tenant_id: string; nome: string; dono_nome: string | null; dono_email: string | null }[]).find((x) => x.tenant_id === tenant);
  if (!c?.dono_email) redirect("/admin/diagnosticos?envio=falhou");
  const envio = await enviarEmail({ para: c.dono_email, ...emailPedirDiagnostico({ nome: c.dono_nome, negocio: c.nome }) });
  if (!envio.ok) redirect("/admin/diagnosticos?envio=falhou");
  await supabase.rpc("admin_cliente_anotar", { p_tenant: tenant, p_tipo: "nota", p_texto: `E-mail do diagnóstico enviado para ${c.dono_email}.` });
  revalidatePath("/admin/diagnosticos");
  redirect("/admin/diagnosticos?envio=ok");
}

export async function gerarDiagnosticoDoMes(formData: FormData) {
  const tenant = String(formData.get("tenant") ?? "");
  if (!tenant) return;
  const supabase = await createClient();
  const { error: semAcesso } = await supabase.rpc("admin_exigir");
  if (semAcesso) return;
  const { data } = await supabase.rpc("evolucao_dados", { p_tenant: tenant });
  if (!data) return;
  let falhou = false;
  try {
    const analise = await gerarAnaliseMensal(data as DadosEvolucao);
    const { error } = await supabase.rpc("admin_evolucao_analise", { p_tenant: tenant, p_analise: analise });
    falhou = Boolean(error);
  } catch (e) {
    console.error("[diagnostico mensal]", e instanceof Error ? e.message : e);
    falhou = true;
  }
  revalidatePath(`/admin/diagnosticos/${tenant}`);
  if (falhou) redirect(`/admin/diagnosticos/${tenant}?ia=falhou`);
}

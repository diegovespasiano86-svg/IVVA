"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { chaveTexto } from "@/lib/organizador-plano";
import type { DadosAtuais } from "@/lib/duplicados";
import { pode } from "@/lib/permissoes";

type Sb = Awaited<ReturnType<typeof createClient>>;

// O negócio SEMPRE vem da sessão; só quem cuida do robô mexe no que ele sabe.
async function dono(supabase: Sb): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  return pode(perfil, "robo") ? (perfil?.tenant_id ?? null) : null;
}

/** O que já está cadastrado, para comparar antes de gravar. */
export async function carregarParaAuditoria(): Promise<DadosAtuais> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return { base: [], regras: [], produtos: [] };

  const [base, tenant, produtos] = await Promise.all([
    supabase.from("knowledge_base").select("id, conteudo").eq("tenant_id", tenantId).order("created_at", { ascending: true }).limit(5000),
    supabase.from("tenants").select("identidade_assistente").eq("id", tenantId).maybeSingle(),
    supabase.from("products").select("id, nome, tipo, preco").eq("tenant_id", tenantId).neq("tipo", "insumo").limit(10000),
  ]);
  // Sem a leitura completa não há auditoria: melhor avisar do que gravar repetido.
  if (base.error || tenant.error || produtos.error) throw new Error("Falha ao ler o cadastro para auditoria");

  return {
    base: (base.data ?? []).map((e) => ({ id: e.id, texto: e.conteudo })),
    regras: ((tenant.data?.identidade_assistente ?? {}) as { regras?: string[] }).regras ?? [],
    produtos: produtos.data ?? [],
  };
}

/** Retira as versões que o dono decidiu não manter. */
export async function resolverDuplicados(pedido: { ids: string[]; regras: string[] }): Promise<{ erro: string | null }> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return { erro: "Só o dono do negócio pode alterar a base de conhecimento." };

  if (pedido.regras.length) {
    const { data: t, error: leitura } = await supabase.from("tenants").select("identidade_assistente").eq("id", tenantId).maybeSingle();
    if (leitura || !t) return { erro: "Não consegui ler as regras. Tente de novo." };
    const atual = (t.identidade_assistente ?? {}) as { regras?: string[] } & Record<string, unknown>;
    const sair = new Set(pedido.regras);
    const { error } = await supabase
      .from("tenants")
      .update({ identidade_assistente: { ...atual, regras: (atual.regras ?? []).filter((r) => !sair.has(chaveTexto(r))) } })
      .eq("id", tenantId);
    if (error) return { erro: "Não consegui atualizar as regras." };
  }

  if (pedido.ids.length) {
    const { error } = await supabase.from("knowledge_base").delete().eq("tenant_id", tenantId).in("id", pedido.ids.slice(0, 500));
    if (error) return { erro: "Não consegui remover os itens repetidos." };
  }

  for (const rota of ["/base-conhecimento", "/robo", "/dashboard"]) revalidatePath(rota);
  return { erro: null };
}

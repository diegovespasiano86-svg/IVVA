"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { escreverComIA, type RespostaIA } from "@/lib/ia-texto";
import { hojeSP } from "@/lib/crm-tarefas";
import { CABECALHO_MODELO, type Lancamento } from "@/lib/financeiro";
import { lerNumero } from "@/lib/catalogo-importacao";

async function dono() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("role").eq("id", user.id).maybeSingle();
  return perfil?.role === "dono" ? supabase : null;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export async function criarConta(formData: FormData) {
  const supabase = await dono();
  if (!supabase) return;
  const tipo = formData.get("tipo") === "receber" ? "receber" : "pagar";
  const descricao = String(formData.get("descricao") ?? "").trim().slice(0, 200);
  const valor = lerNumero(String(formData.get("valor") ?? ""));
  const vencimento = String(formData.get("vencimento") ?? "");
  if (!descricao || !valor || valor <= 0 || !DATA.test(vencimento)) return;
  const { error } = await supabase.from("fin_contas").insert({ tipo, descricao, valor, vencimento, categoria: String(formData.get("categoria") ?? "").trim().slice(0, 60) || null });
  if (error) console.error("[financeiro] criar", error.message);
  revalidatePath("/financeiro");
}

export async function marcarConta(formData: FormData) {
  const supabase = await dono();
  const id = String(formData.get("id") ?? "");
  if (!supabase || !id) return;
  await supabase.from("fin_contas").update({ pago_em: formData.get("desfazer") ? null : hojeSP() }).eq("id", id);
  revalidatePath("/financeiro");
}

export async function apagarConta(formData: FormData) {
  const supabase = await dono();
  const id = String(formData.get("id") ?? "");
  if (!supabase || !id) return;
  await supabase.from("fin_contas").delete().eq("id", id);
  revalidatePath("/financeiro");
}

export async function importarLancamentos(itens: Lancamento[]): Promise<{ erro?: string; lote?: string }> {
  const supabase = await dono();
  if (!supabase) return { erro: "Só o administrador importa lançamentos." };
  if (!Array.isArray(itens) || !itens.length || itens.length > 1000) return { erro: "Envie de 1 a 1.000 linhas por vez." };
  const lote = randomUUID();
  const linhas = itens
    .filter((i) => DATA.test(i.data) && Number(i.valor) > 0)
    .map((i) => ({
      tipo: i.tipo === "pagar" ? "pagar" : "receber",
      descricao: String(i.descricao || "Lançamento").slice(0, 200),
      categoria: String(i.categoria || "").slice(0, 60) || null,
      valor: Number(i.valor),
      vencimento: i.data,
      pago_em: i.pago ? i.data : null,
      lote,
    }));
  if (!linhas.length) return { erro: "Nenhuma linha válida." };
  const { error } = await supabase.from("fin_contas").insert(linhas);
  if (error) {
    console.error("[financeiro] importar", error.message);
    return { erro: "Não consegui salvar. Nada foi importado." };
  }
  revalidatePath("/financeiro");
  return { lote };
}

export async function desfazerLote(lote: string): Promise<{ erro?: string }> {
  const supabase = await dono();
  if (!supabase || !lote) return { erro: "Não consegui desfazer." };
  const { error } = await supabase.from("fin_contas").delete().eq("lote", lote);
  revalidatePath("/financeiro");
  return error ? { erro: "Não consegui desfazer." } : {};
}

export async function organizarComIA(anotacoes: string): Promise<RespostaIA> {
  const supabase = await dono();
  if (!supabase) return { erro: "Só o administrador usa este recurso." };
  if (!anotacoes.trim()) return { erro: "Cole as anotações primeiro." };
  if (anotacoes.length > 6000) return { erro: "Texto muito grande: envie em partes menores." };
  return escreverComIA(
    supabase,
    "financeiro_planilha",
    `Transforme as anotações em CSV com separador ponto e vírgula e exatamente este cabeçalho: ${CABECALHO_MODELO}. tipo é "entrada" ou "saida". data no formato DD/MM/AAAA (hoje é ${hojeSP()}). valor com vírgula decimal e sem sinal. situacao é "pago" ou "pendente". Não invente linhas nem valores: ignore o que não tiver valor. Responda somente o CSV, sem markdown.`,
    anotacoes,
    2000,
  );
}

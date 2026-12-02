"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CAMPOS, lerNumero, type Numeros } from "@/lib/evolucao";

export type EstadoFoto = { erro: string | null; ok?: string };

/** Grava os números informados. O banco confere se é o administrador do negócio (ou a equipe da ivva). */
export async function salvarFoto(_prev: EstadoFoto, formData: FormData): Promise<EstadoFoto> {
  const tipo = String(formData.get("tipo") ?? "");
  const tenant = String(formData.get("tenant") ?? "") || null;
  const numeros: Numeros = {};
  for (const c of CAMPOS) {
    const texto = String(formData.get(c.id) ?? "").trim();
    if (!texto) continue;
    const n = lerNumero(texto);
    if (n === null || (c.formato === "nota" && n > 5)) return { erro: `Confira o campo “${c.rotulo}”.` };
    numeros[c.id] = n;
  }
  if (Object.keys(numeros).length === 0) return { erro: "Preencha pelo menos um número." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("evolucao_salvar", {
    p_tipo: tipo,
    p_numeros: numeros,
    p_observacao: String(formData.get("observacao") ?? "").trim() || null,
    p_tenant: tenant,
  });
  if (error) {
    if (error.message.includes("marco_zero_fechado")) return { erro: "O ponto de partida já foi fechado (30 dias). Use a revisão ou fale com a ivva." };
    console.error("[evolucao] salvar", error.message);
    return { erro: "Não consegui salvar agora. Tente de novo." };
  }
  revalidatePath("/relatorios/evolucao");
  revalidatePath("/admin/diagnosticos");
  if (tenant) revalidatePath(`/admin/diagnosticos/${tenant}`);
  return { erro: null, ok: "Salvo." };
}

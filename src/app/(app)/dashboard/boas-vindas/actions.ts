"use server";

import { revalidatePath } from "next/cache";
import { sessaoDono } from "@/lib/dono";
import type { TipoNegocio } from "@/lib/tipo-negocio";

export async function salvarTipoNegocio(tipo: TipoNegocio): Promise<{ erro?: string }> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador faz essa escolha." };
  const { error } = await s.supabase.rpc("negocio_tipo_salvar", { p_tipo: tipo });
  if (error) {
    console.error("[tipo-negocio]", error.message);
    return { erro: "Não consegui salvar agora." };
  }
  revalidatePath("/", "layout");
  return {};
}

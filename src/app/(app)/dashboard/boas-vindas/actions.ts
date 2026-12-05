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

/** Quem recebe os avisos no celular ("Precisam de você" e pedidos): toda a equipe ou só o dono. */
export async function salvarQuemRecebeAvisos(quem: "todos" | "dono"): Promise<{ erro?: string }> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador faz essa escolha." };
  if (quem !== "todos" && quem !== "dono") return { erro: "Escolha uma das opções." };
  const { error } = await s.supabase.rpc("implantacao_marcar", { p_chave: "avisos_quem", p_valor: quem });
  if (error) {
    console.error("[implantação] avisos_quem", error.message);
    return { erro: "Não consegui salvar agora." };
  }
  revalidatePath("/dashboard/boas-vindas");
  return {};
}

/** Fecha o passo "Equipe e avisos no celular" da implantação. */
export async function concluirAvisos(): Promise<{ erro?: string }> {
  const s = await sessaoDono();
  if (!s) return { erro: "Só o administrador faz isso." };
  const { error } = await s.supabase.rpc("implantacao_marcar", { p_chave: "avisos_em" });
  if (error) {
    console.error("[implantação] avisos_em", error.message);
    return { erro: "Não consegui salvar agora." };
  }
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/dashboard");
  return {};
}

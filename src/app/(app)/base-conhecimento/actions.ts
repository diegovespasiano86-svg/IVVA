"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { extrairEntradasConhecimento } from "@/lib/extracao-conhecimento";
import { transcreverAudio } from "@/lib/transcricao";
import { pode } from "@/lib/permissoes";

// Limite do envio de formulário (ver next.config.ts), com folga.
const TAMANHO_MAX = 4 * 1024 * 1024 - 50_000;

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

async function obterTenantId(supabase: SupabaseServerClient): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, permissoes")
    .eq("id", user.id)
    .maybeSingle();
  return pode(perfil, "robo") ? (perfil?.tenant_id ?? null) : null;
}

export async function criarEntrada(formData: FormData) {
  const conteudo = String(formData.get("conteudo") ?? "").trim();
  if (!conteudo) return;

  const supabase = await createClient();
  const tenantId = await obterTenantId(supabase);
  if (!tenantId) return;

  await supabase.from("knowledge_base").insert({
    tenant_id: tenantId,
    tipo: "texto",
    conteudo,
  });

  revalidatePath("/base-conhecimento");
  revalidatePath("/dashboard/boas-vindas");
}

export async function removerEntrada(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createClient();
  await supabase.from("knowledge_base").delete().eq("id", id);

  revalidatePath("/base-conhecimento");
  revalidatePath("/dashboard/boas-vindas");
}

export async function editarEntrada(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const conteudo = String(formData.get("conteudo") ?? "").trim();
  if (!id || !conteudo) return;

  const supabase = await createClient();
  // Frase do modelo do nicho que o dono editou passa a ser dele: o robô só usa o que o dono escreveu ou aprovou.
  await supabase.from("knowledge_base").update({ conteudo, tipo: "texto" }).eq("id", id).eq("tipo", "template");
  await supabase.from("knowledge_base").update({ conteudo }).eq("id", id);

  revalidatePath("/base-conhecimento");
  revalidatePath("/dashboard/boas-vindas");
}

// Apaga o arquivo enviado (do Storage e do registro) — não mexe nos itens
// da base de conhecimento já salvos a partir dele, pra não sumir com algo
// que o dono já revisou e aprovou.
export async function removerArquivo(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createClient();

  const { data: arquivo } = await supabase
    .from("knowledge_files")
    .select("storage_path")
    .eq("id", id)
    .maybeSingle();

  if (arquivo?.storage_path) {
    await supabase.storage.from("base-conhecimento").remove([arquivo.storage_path]);
  }

  await supabase.from("knowledge_files").delete().eq("id", id);

  revalidatePath("/base-conhecimento");
  revalidatePath("/dashboard/boas-vindas");
}

export type ExtracaoState = {
  entradas: string[];
  erro: string | null;
  aviso: string | null;
  arquivoId: string | null;
};

export async function processarAudio(
  _prevState: ExtracaoState,
  formData: FormData,
): Promise<ExtracaoState> {
  const audio = formData.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return { entradas: [], erro: "Grave um áudio antes de enviar.", aviso: null, arquivoId: null };
  }
  if (audio.size > TAMANHO_MAX) {
    return { entradas: [], erro: "Áudio grande demais.", aviso: null, arquivoId: null };
  }

  const buffer = Buffer.from(await audio.arrayBuffer());
  const mimeType = audio.type || "audio/webm";

  const transcricao = await transcreverAudio(buffer.toString("base64"), mimeType);
  if (!transcricao) {
    return {
      entradas: [],
      erro:
        "Não consegui transcrever esse áudio — a transcrição por voz ainda não está configurada nesse negócio. Fale com a gente.",
      aviso: null,
      arquivoId: null,
    };
  }

  try {
    const { entradas, truncado } = await extrairEntradasConhecimento({ texto: transcricao });
    if (entradas.length === 0) {
      return {
        entradas: [],
        erro: `Transcrevi, mas não encontrei fatos claros: "${transcricao}"`,
        aviso: null,
        arquivoId: null,
      };
    }
    return {
      entradas,
      erro: null,
      aviso: truncado
        ? "O áudio era longo e a IA parou no meio — revise, alguns trechos podem ter ficado de fora."
        : null,
      arquivoId: null,
    };
  } catch (err) {
    return {
      entradas: [],
      erro: err instanceof Error ? err.message : "Falha ao interpretar o áudio.",
      aviso: null,
      arquivoId: null,
    };
  }
}

export async function salvarEntradas(formData: FormData) {
  const tipo = String(formData.get("tipo") ?? "texto");
  const arquivoId = String(formData.get("arquivo_id") ?? "").trim() || null;
  const entradas = formData
    .getAll("entrada")
    .map((e) => String(e).trim())
    .filter(Boolean);
  if (entradas.length === 0) return;

  const supabase = await createClient();
  const tenantId = await obterTenantId(supabase);
  if (!tenantId) return;

  await supabase.from("knowledge_base").insert(
    entradas.map((conteudo) => ({
      tenant_id: tenantId,
      tipo,
      conteudo,
    })),
  );

  if (arquivoId) {
    await supabase
      .from("knowledge_files")
      .update({ entradas_geradas: entradas.length })
      .eq("id", arquivoId);
  }

  revalidatePath("/base-conhecimento");
  revalidatePath("/dashboard/boas-vindas");
}

// Sugestão vinda de um ticket de SAC resolvido — aceitar vira item real
// da base de conhecimento; ignorar só some da lista de pendentes. Mesmo
// padrão de "IA sugere, humano confirma" do histórico de WhatsApp no CRM.
export async function confirmarSugestaoConhecimento(formData: FormData) {
  const sugestaoId = String(formData.get("sugestao_id") ?? "");
  if (!sugestaoId) return;

  const supabase = await createClient();
  const tenantId = await obterTenantId(supabase);
  if (!tenantId) return;

  const { data: sugestao } = await supabase
    .from("knowledge_base_sugestoes")
    .select("conteudo_sugerido")
    .eq("id", sugestaoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!sugestao) return;

  await supabase.from("knowledge_base").insert({
    tenant_id: tenantId,
    tipo: "sac",
    conteudo: sugestao.conteudo_sugerido,
  });

  await supabase
    .from("knowledge_base_sugestoes")
    .update({ confirmado: true })
    .eq("id", sugestaoId);

  revalidatePath("/base-conhecimento");
  revalidatePath("/dashboard/boas-vindas");
}

export async function ignorarSugestaoConhecimento(formData: FormData) {
  const sugestaoId = String(formData.get("sugestao_id") ?? "");
  if (!sugestaoId) return;

  const supabase = await createClient();
  const tenantId = await obterTenantId(supabase);
  if (!tenantId) return;

  await supabase
    .from("knowledge_base_sugestoes")
    .update({ confirmado: true })
    .eq("id", sugestaoId)
    .eq("tenant_id", tenantId);

  revalidatePath("/base-conhecimento");
  revalidatePath("/dashboard/boas-vindas");
}

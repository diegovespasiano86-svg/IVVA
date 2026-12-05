import type { SupabaseClient } from "@supabase/supabase-js";

/** O endereço salvo em "Endereço e horário" (a entrada "Endereço" da base de conhecimento). */
export async function lerEndereco(supabase: SupabaseClient): Promise<{ endereco: string; cidade: string }> {
  const { data } = await supabase.from("knowledge_base").select("conteudo").eq("tipo", "texto").eq("titulo", "Endereço").limit(1).maybeSingle();
  const texto = String(data?.conteudo ?? "")
    .replace(/^Endereço:\s*/i, "")
    .replace(/\.$/, "");
  const [endereco = "", cidade = ""] = texto.split(" · ");
  return { endereco: endereco.trim(), cidade: cidade.trim() };
}

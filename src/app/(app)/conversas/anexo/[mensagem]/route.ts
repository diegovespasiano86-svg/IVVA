import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_ANEXOS, type Anexo } from "@/lib/anexos";

// Endereço fixo de um anexo: a RLS confere o negócio e redireciona para um link temporário.
// (Endereço estável evita a foto piscar a cada atualização automática da conversa.)
export async function GET(req: Request, { params }: { params: Promise<{ mensagem: string }> }) {
  const { mensagem } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(mensagem)) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data } = await supabase.from("messages").select("anexo").eq("id", mensagem).maybeSingle();
  const anexo = data?.anexo as Anexo | null | undefined;
  if (!anexo?.path) return new NextResponse(null, { status: 404 });
  const baixar = new URL(req.url).searchParams.has("baixar");
  const { data: link } = await supabase.storage
    .from(BUCKET_ANEXOS)
    .createSignedUrl(anexo.path, 3600, baixar ? { download: anexo.nome } : undefined);
  if (!link) return new NextResponse(null, { status: 404 });
  const resposta = NextResponse.redirect(link.signedUrl, 302);
  resposta.headers.set("Cache-Control", "private, max-age=3000");
  return resposta;
}

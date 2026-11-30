import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { gerarFala } from "@/lib/fala";
import { acharVoz, fraseAmostra } from "@/lib/vozes";

// Amostra de cada voz para o dono ouvir antes de escolher. São só quatro frases fixas:
// ficam guardadas na memória do servidor e no navegador, para quase não gerar custo.
const guardadas = new Map<string, string>();

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Entre na sua conta para ouvir." }, { status: 401 });

  const voz = acharVoz(req.nextUrl.searchParams.get("voz"));
  if (!voz) return NextResponse.json({ erro: "Voz desconhecida." }, { status: 400 });

  let audio = guardadas.get(voz.id);
  if (!audio) {
    const fala = await gerarFala(fraseAmostra(voz.genero), voz.id, "mp3");
    if (!fala) return NextResponse.json({ erro: "A amostra não está disponível agora." }, { status: 503 });
    audio = fala.base64;
    guardadas.set(voz.id, audio);
  }

  return new NextResponse(Buffer.from(audio, "base64"), {
    headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=604800" },
  });
}

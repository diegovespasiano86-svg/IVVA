// Lê UM lote do material que o dono enviou para a base de conhecimento e devolve o que a Ivva entendeu.
// Rota (e não server action) para o navegador poder ler vários lotes ao mesmo tempo.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { caminhoDoNegocio } from "@/lib/leitura-base";
import { organizarInformacoes } from "@/lib/organizador";
import { dividirEmPartes, PARTES_POR_LOTE } from "@/lib/organizador-plano";

export const maxDuration = 60;

const erro = (mensagem: string, status = 400) => NextResponse.json({ erro: mensagem }, { status });

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return erro("Entre de novo no app.", 401);
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  const tenantId = pode(perfil, "robo") ? (perfil?.tenant_id ?? null) : null;
  if (!tenantId) return erro("Só o dono do negócio pode configurar o robô.", 403);

  const corpo = (await request.json().catch(() => ({}))) as { fonte?: unknown; pdf?: unknown; indice?: unknown; pergunta?: unknown };
  const fonte = typeof corpo.fonte === "string" ? corpo.fonte : "";
  const indice = typeof corpo.indice === "number" && Number.isInteger(corpo.indice) && corpo.indice >= 0 ? corpo.indice : -1;
  const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.slice(0, 300) : "";
  if (!caminhoDoNegocio(fonte, tenantId) || indice < 0) return erro("Pedido inválido.");

  // Só conta o uso: organizar a base não tem limite (a função do banco sempre libera este tipo).
  const { data: liberado } = await supabase.rpc("ia_registrar_uso", { p_tipo: "organizar_informacoes", p_limite: 2000 });
  if (liberado !== true) return erro("Você atingiu o limite diário desta função. Tente amanhã.", 429);

  const baixado = await supabase.storage.from("base-conhecimento").download(fonte);
  if (baixado.error || !baixado.data) return erro("Não encontrei o arquivo enviado. Envie de novo.", 404);
  const buffer = Buffer.from(await baixado.data.arrayBuffer());

  try {
    if (corpo.pdf === true) {
      const r = await organizarInformacoes({ pdfBase64: buffer.toString("base64"), pergunta: pergunta || undefined });
      return NextResponse.json(r);
    }
    const partes = dividirEmPartes(buffer.toString("utf-8").trim()).slice(indice * PARTES_POR_LOTE, (indice + 1) * PARTES_POR_LOTE);
    const r = await organizarInformacoes({ texto: partes.join("\n"), pergunta: pergunta || undefined });
    return NextResponse.json(r);
  } catch (e) {
    console.error("[ler-lote]", tenantId, fonte, indice, e);
    const msg = e instanceof Error ? e.message : "";
    if (corpo.pdf === true && /page|pages|too large|maximum/i.test(msg)) {
      return erro("Este PDF é grande demais para ler de uma vez (mais de 100 páginas). Salve como Word (.docx) ou texto e envie de novo.", 422);
    }
    return erro("Não consegui ler esta parte agora.", 502);
  }
}

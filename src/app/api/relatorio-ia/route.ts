import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@/lib/supabase/server";
import { relatorioDoNegocio } from "@/lib/relatorios-avisos";

export const runtime = "nodejs";

/** Entrega o PDF do relatório só a quem está logado no negócio dono dele. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Entre na ivva para ver o relatório.", { status: 401 });

  const { data: perfil } = await supabase.from("users").select("tenant_id").eq("id", user.id).maybeSingle();
  const relatorio = relatorioDoNegocio(perfil?.tenant_id);
  if (!relatorio) return new Response("Relatório não encontrado.", { status: 404 });

  try {
    const pdf = await readFile(path.join(process.cwd(), "private", "relatorios", relatorio.arquivo));
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${relatorio.arquivo}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Relatório indisponível no momento.", { status: 404 });
  }
}

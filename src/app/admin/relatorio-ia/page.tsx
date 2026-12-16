import { readFile } from "node:fs/promises";
import path from "node:path";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { enviarEmail } from "@/lib/email";
import { ASSUNTO, DESTINO, HTML, TEXTO } from "./email";

async function exigirAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("is_platform_admin").eq("id", user?.id ?? "").maybeSingle();
  if (!perfil?.is_platform_admin) redirect("/dashboard");
}

async function enviar() {
  "use server";
  await exigirAdmin();
  const pdf = await readFile(path.join(process.cwd(), "private/relatorios/toque-de-minas-2026-12.pdf"));
  const r = await enviarEmail({
    para: DESTINO,
    assunto: ASSUNTO,
    html: HTML,
    texto: TEXTO,
    anexos: [{ nome: "Relatorio-IA-Toque-de-Minas.pdf", base64: pdf.toString("base64") }],
  });
  redirect(`/admin/relatorio-ia?r=${r.ok ? "ok" : "erro"}`);
}

export default async function Pagina({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  await exigirAdmin();
  const { r } = await searchParams;
  return (
    <main style={{ maxWidth: 680, margin: "0 auto", padding: 16 }}>
      <h1>Relatório de IA para {DESTINO}</h1>
      <p><b>Assunto:</b> {ASSUNTO}</p>
      <div dangerouslySetInnerHTML={{ __html: HTML }} />
      {r === "ok" ? (
        <p><b>E-mail enviado.</b></p>
      ) : (
        <form action={enviar}>
          {r === "erro" && <p>O envio falhou. Veja o registro na Vercel.</p>}
          <button type="submit" style={{ margin: "16px 0", padding: "12px 20px", background: "#6d5be0", color: "#fff", borderRadius: 99 }}>Enviar e-mail com o PDF</button>
        </form>
      )}
    </main>
  );
}

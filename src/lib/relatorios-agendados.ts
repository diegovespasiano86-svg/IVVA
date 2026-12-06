import type { SupabaseClient } from "@supabase/supabase-js";
import { enviarEmail } from "@/lib/email";
import { lerPeriodo, type Celula, type Dataset } from "@/lib/relatorios";
import { COLUNAS, descreverFiltros, executarSpec, normalizarSpec, type Fonte } from "@/lib/relatorio-spec";

type Vencido = { id: string; tenant_id: string; titulo: string; spec: unknown; envio: string; envio_para: string; negocio: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ROTULO = { diario: "diário", semanal: "semanal", mensal: "mensal" } as Record<string, string>;

function celula(v: Celula, col: string): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number" && col.includes("(R$)")) return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return String(v);
}

/** Envia por e-mail os relatórios agendados que já estão na hora. Roda dentro do cron diário. */
export async function enviarRelatoriosAgendados(supabase: SupabaseClient, secret: string): Promise<{ enviados: number; falhas: number }> {
  const { data, error } = await supabase.rpc("relatorios_agendados_vencidos", { p_secret: secret });
  if (error) {
    // Tabela ainda não criada ou erro de rede: o cron diário não pode parar por causa disso.
    console.error("[relatorios agendados] listar", error.message);
    return { enviados: 0, falhas: 0 };
  }
  let enviados = 0;
  let falhas = 0;
  for (const r of (data ?? []) as Vencido[]) {
    try {
      const spec = normalizarSpec(r.spec);
      const periodo = lerPeriodo(spec.periodo);
      const { data: linhas } = await supabase.rpc("relatorio_cron_linhas", { p_secret: secret, p_tenant: r.tenant_id, p_fonte: spec.fonte, p_desde: periodo.desde.toISOString() });
      const ds: Dataset = { arquivo: "", titulo: spec.titulo, colunas: COLUNAS[spec.fonte as Fonte].todas, linhas: (linhas ?? []) as Celula[][] };
      const res = executarSpec(spec, ds);

      const cab = res.colunas.map((c) => `<th style="text-align:left;padding:6px 10px;border-bottom:1px solid #ddd">${esc(c)}</th>`).join("");
      const corpo = res.linhas
        .slice(0, 30)
        .map((l) => `<tr>${l.map((v, j) => `<td style="padding:6px 10px;border-bottom:1px solid #eee">${esc(celula(v, res.colunas[j]))}</td>`).join("")}</tr>`)
        .join("");
      const html = `<div style="font-family:Arial,sans-serif;color:#1c1830"><h2 style="margin:0 0 4px">${esc(spec.titulo)}</h2>
        <p style="color:#6b6785;margin:0 0 14px">${esc(r.negocio)} · ${res.total} registros · ${esc(descreverFiltros(spec))}</p>
        ${res.total ? `<table style="border-collapse:collapse;font-size:13px"><tr>${cab}</tr>${corpo}</table>` : "<p>Nenhum registro neste recorte.</p>"}
        ${res.linhas.length > 30 ? "<p style=\"color:#6b6785\">Mostrando só o começo. Veja tudo no sistema em Relatórios → Peça à Ivva.</p>" : ""}
        <p style="color:#6b6785;font-size:12px;margin-top:18px">Você recebe este relatório ${esc(ROTULO[r.envio] ?? r.envio)}. Para parar, abra Relatórios → Peça à Ivva → Meus relatórios.</p></div>`;
      const texto = `${spec.titulo}\n${r.negocio} · ${res.total} registros\n${res.linhas.slice(0, 30).map((l) => l.map((v, j) => celula(v, res.colunas[j])).join(" | ")).join("\n")}`;

      const ok = await enviarEmail({ para: r.envio_para, assunto: `Seu relatório: ${spec.titulo}`, html, texto });
      if (ok.ok) {
        await supabase.rpc("relatorio_marcar_enviado", { p_secret: secret, p_id: r.id });
        enviados++;
      } else {
        falhas++;
      }
    } catch (err) {
      console.error("[relatorios agendados] falha", r.id, err);
      falhas++;
    }
  }
  return { enviados, falhas };
}

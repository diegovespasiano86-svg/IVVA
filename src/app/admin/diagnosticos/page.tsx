import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardList, Download } from "lucide-react";
import PageHeader from "@/components/page-header";
import KpiCard from "@/components/kpi-card";
import { createClient } from "@/lib/supabase/server";
import { situacao, type LinhaAdmin } from "./situacao";
import { dataBR, formatar } from "@/lib/evolucao";
import { pedirDiagnostico } from "./actions";

export const maxDuration = 60;

export default async function DiagnosticosAdmin({ searchParams }: { searchParams: Promise<{ envio?: string }> }) {
  const { envio } = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_evolucao_lista");
  if (error) redirect("/dashboard");
  const linhas = (data ?? []) as LinhaAdmin[];
  const conta = (r: string) => linhas.filter((l) => situacao(l).rotulo === r).length;

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-[1200px]">
        <PageHeader
          icon={ClipboardList}
          title="Diagnósticos"
          subtitle="Marco zero, evolução e revisões de todos os clientes"
          actions={
            <div className="flex flex-wrap gap-2">
              {/* download de arquivo: precisa ser <a>, não navegação do Next */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/admin/diagnosticos/exportar" className="btn btn-secondary btn-md">
                <Download size={15} /> Planilha
              </a>
              <Link href="/admin/painel" className="btn btn-ghost btn-md">Gestão</Link>
              <Link href="/dashboard" className="btn btn-ghost btn-md">Voltar pro app</Link>
            </div>
          }
        />
        {envio === "ok" && <p role="status" className="card mb-4 px-4 py-3 text-[13px] font-semibold text-teal">E-mail enviado.</p>}
        {envio === "falhou" && <p role="alert" className="card mb-4 px-4 py-3 text-[13px] font-semibold text-coral">Não consegui enviar o e-mail.</p>}

        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard label="Clientes" numero={linhas.length} />
          <KpiCard label="Em dia" numero={conta("Em dia")} />
          <KpiCard label="Falta marco zero" numero={conta("Sem marco zero") + conta("Marco zero incompleto")} accent />
          <KpiCard label="Revisão vencendo ou atrasada" numero={conta("Revisão vencendo") + conta("Revisão atrasada")} />
        </div>

        <div className="card overflow-x-auto px-4 py-2">
          <table className="w-full min-w-[860px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-wide text-ink-faint">
              <tr>
                <th className="py-2 pr-3">Cliente</th>
                <th className="py-2 pr-3">Situação</th>
                <th className="py-2 pr-3 text-right">Faturamento antes</th>
                <th className="py-2 pr-3 text-right">Hoje</th>
                <th className="py-2 pr-3">Próxima revisão</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {linhas.map((l) => {
                const s = situacao(l);
                return (
                  <tr key={l.tenant_id}>
                    <td className="py-2.5 pr-3">
                      <Link href={`/admin/diagnosticos/${l.tenant_id}`} className="font-bold hover:underline">{l.nome}</Link>
                      <span className="block text-[11.5px] text-ink-faint">{l.dono_nome ?? "Sem administrador"} · {l.plano ?? "sem plano"}</span>
                    </td>
                    <td className="py-2.5 pr-3"><span className={`badge ${s.classe}`}>{s.rotulo}</span></td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {l.zero?.faturamento !== undefined ? formatar(l.zero.faturamento, "brl") : <span className="text-ink-faint">{l.faixa ?? "—"}</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-bold tabular-nums">{formatar(l.atual?.faturamento, "brl")}</td>
                    <td className="py-2.5 pr-3">{l.proxima ? dataBR(l.proxima) : "—"}</td>
                    <td className="py-2.5 text-right">
                      <div className="flex justify-end gap-2">
                        <Link href={`/admin/diagnosticos/${l.tenant_id}`} className="btn btn-secondary btn-sm">Abrir</Link>
                        <form action={pedirDiagnostico}>
                          <input type="hidden" name="tenant" value={l.tenant_id} />
                          <button type="submit" className="btn btn-ghost btn-sm" disabled={!l.dono_email}>
                            {l.pedido_em ? "Pedir de novo" : "Pedir por e-mail"}
                          </button>
                        </form>
                      </div>
                      {l.pedido_em && <span className="text-[11px] text-ink-faint">pedido em {dataBR(l.pedido_em)}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

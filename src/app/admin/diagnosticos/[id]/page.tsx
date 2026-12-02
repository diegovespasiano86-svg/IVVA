import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClipboardList, Sparkles } from "lucide-react";
import PageHeader from "@/components/page-header";
import PainelEvolucao from "@/components/evolucao/painel";
import { createClient } from "@/lib/supabase/server";
import { ETAPAS_DIAGNOSTICO } from "@/lib/diagnostico";
import { dataBR, rotuloMes, type DadosEvolucao } from "@/lib/evolucao";
import { gerarDiagnosticoDoMes } from "../actions";

export const maxDuration = 60;

const BLOCOS = [
  ["Avanços", "avancos"],
  ["Pontos de atenção", "atencao"],
  ["Plano do mês", "plano_do_mes"],
  ["Dados que faltam", "faltam_dados"],
] as const;

export default async function FichaDiagnostico({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ia?: string }> }) {
  const { id } = await params;
  const { ia } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { error: semAcesso } = await supabase.rpc("admin_exigir");
  if (semAcesso) redirect("/dashboard");
  const { data } = await supabase.rpc("evolucao_dados", { p_tenant: id });
  const dados = data as DadosEvolucao | null;
  if (!dados?.negocio) notFound();

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-[1040px]">
        <PageHeader
          icon={ClipboardList}
          title={dados.negocio.nome}
          subtitle={`Plano ${dados.negocio.plano ?? "—"} · cliente desde ${dataBR(dados.negocio.desde)}`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Link href={`/admin/clientes/${id}`} className="btn btn-secondary btn-md">Implantação e anotações</Link>
              <Link href="/admin/diagnosticos" className="btn btn-ghost btn-md">Todos os clientes</Link>
            </div>
          }
        />

        <section className="card mb-4 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[14.5px] font-extrabold">Diagnóstico do mês · IVVA Estúdio</h2>
              <p className="text-[12px] text-ink-soft">Gerado só quando você clica (usa IA).</p>
            </div>
            <form action={gerarDiagnosticoDoMes}>
              <input type="hidden" name="tenant" value={id} />
              <button type="submit" className="btn btn-primary btn-md">
                <Sparkles size={15} /> Gerar diagnóstico do mês
              </button>
            </form>
          </div>
          {ia === "falhou" && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-coral">A IA não respondeu. Tente de novo.</p>}
          {dados.analises.map((a, i) => (
            <details key={a.referencia} open={i === 0} className="mt-3 border-t border-border pt-3">
              <summary className="cursor-pointer text-[13px] font-bold">{rotuloMes(a.referencia)} · gerado em {dataBR(a.created_at)}</summary>
              <p className="mt-2 text-[13px]">{a.analise.resumo}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {BLOCOS.map(([titulo, chave]) => (
                  <div key={chave} className="rounded-[12px] bg-surface-soft px-3.5 py-3">
                    <h3 className="text-[12.5px] font-extrabold">{titulo}</h3>
                    <ul className="mt-1 list-disc pl-4 text-[12.5px] text-ink-soft">
                      {(a.analise[chave] ?? []).map((t) => <li key={t}>{t}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </section>

        <PainelEvolucao dados={dados} tenant={id} />

        <section className="card mt-4 px-5 py-4">
          <h2 className="text-[14.5px] font-extrabold">Respostas do primeiro acesso</h2>
          {dados.respostas ? (
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              {ETAPAS_DIAGNOSTICO.flatMap((e) => e.perguntas).map((p) => {
                const v = dados.respostas![p.id];
                return (
                  <div key={p.id}>
                    <dt className="text-[11.5px] font-semibold text-ink-faint">{p.rotulo}</dt>
                    <dd className="text-[13px]">{(Array.isArray(v) ? v.join(", ") : v) || "—"}</dd>
                  </div>
                );
              })}
            </dl>
          ) : (
            <p className="mt-2 text-[12.5px] text-ink-faint">Este cliente não respondeu o diagnóstico de entrada.</p>
          )}
        </section>
      </div>
    </div>
  );
}

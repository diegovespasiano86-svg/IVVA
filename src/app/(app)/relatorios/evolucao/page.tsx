import { redirect } from "next/navigation";
import { Lock, TrendingUp } from "lucide-react";
import PageHeader from "@/components/page-header";
import PainelEvolucao from "@/components/evolucao/painel";
import { createClient } from "@/lib/supabase/server";
import { ETAPAS_DIAGNOSTICO } from "@/lib/diagnostico";
import type { DadosEvolucao } from "@/lib/evolucao";

export default async function EvolucaoPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  const { data, error } = await supabase.rpc("evolucao_dados");
  const dados = data as DadosEvolucao | null;

  return (
    <div className="max-w-[1040px]">
      <PageHeader icon={TrendingUp} title="Evolução do negócio" subtitle="De onde você partiu, onde está e o que a ivva fez" />
      <p className="mb-4 flex items-start gap-2 rounded-[12px] bg-surface-soft px-3.5 py-2.5 text-[12.5px] text-ink-soft">
        <Lock size={15} className="mt-0.5 shrink-0 text-purple" aria-hidden />
        <span>
          <b className="text-ink">Só o administrador do seu negócio vê esta página.</b> A equipe da ivva acompanha estes números para te ajudar. Quanto mais precisa a informação, mais real o resultado do ROI.
        </span>
      </p>

      {error || !dados ? (
        <p className="card px-5 py-6 text-[13px] text-coral">Não consegui carregar agora. Atualize a página.</p>
      ) : (
        <>
          <PainelEvolucao dados={dados} />
          {dados.respostas && (
            <details className="card mt-4 px-5 py-4">
              <summary className="cursor-pointer text-[14.5px] font-extrabold">O que você contou no diagnóstico</summary>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {ETAPAS_DIAGNOSTICO.flatMap((e) => e.perguntas).map((p) => {
                  const v = dados.respostas![p.id];
                  const texto = Array.isArray(v) ? v.join(", ") : v;
                  return texto ? (
                    <div key={p.id}>
                      <dt className="text-[11.5px] font-semibold text-ink-faint">{p.rotulo}</dt>
                      <dd className="text-[13px]">{texto}</dd>
                    </div>
                  ) : null;
                })}
              </dl>
            </details>
          )}
        </>
      )}
    </div>
  );
}

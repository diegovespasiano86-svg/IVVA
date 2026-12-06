import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { carregarDataset } from "@/lib/relatorios-dados";
import { lerPeriodo } from "@/lib/relatorios";
import { executarSpec, normalizarSpec, type Resultado, type Spec } from "@/lib/relatorio-spec";
import RelatorioVisual from "@/components/relatorio-visual";

/** Relatórios que o dono fixou em Relatórios → Peça à Ivva (até 5). Cada um é calculado na hora, com os dados de hoje. */
export default async function RelatoriosFixados() {
  const supabase = await createClient();
  const { data } = await supabase.from("relatorios_salvos").select("id, spec").eq("painel", true).order("created_at", { ascending: true }).limit(5);
  if (!data?.length) return null;

  const itens = await Promise.all(
    data.map(async (r): Promise<{ id: string; spec: Spec; resultado: Resultado } | null> => {
      try {
        const spec = normalizarSpec(r.spec);
        const ds = await carregarDataset(supabase, spec.fonte, lerPeriodo(spec.periodo));
        return { id: r.id as string, spec, resultado: executarSpec(spec, ds) };
      } catch {
        return null;
      }
    }),
  );
  const prontos = itens.filter((i): i is NonNullable<typeof i> => i !== null);
  if (!prontos.length) return null;

  return (
    <section className="mt-5" aria-label="Seus relatórios">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[15px] font-extrabold">Seus relatórios</h2>
        <Link href="/relatorios?aba=pedir" className="text-[12.5px] font-bold text-purple hover:underline">
          Gerenciar
        </Link>
      </div>
      <div className="grid gap-3.5 lg:grid-cols-2">
        {prontos.map((i) => (
          <div key={i.id} className="card px-5 py-4">
            <p className="text-[14px] font-bold">{i.spec.titulo}</p>
            <p className="mb-3 text-[12px] text-ink-faint">{i.resultado.total} registros</p>
            <RelatorioVisual spec={i.spec} resultado={i.resultado} curto />
          </div>
        ))}
      </div>
    </section>
  );
}

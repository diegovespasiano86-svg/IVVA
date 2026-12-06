import { DonutChart, LineAreaChart, VBarChart } from "@/components/charts";
import type { Formato } from "@/components/chart-utils";
import type { Grafico, Resultado, Spec } from "@/lib/relatorio-spec";

function formatoDe(spec: Spec): Formato {
  return spec.somar && spec.somar.includes("(R$)") ? "brl" : "numero";
}

function valorCelula(v: unknown, col: string): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number" && col.includes("(R$)")) return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return String(v).slice(0, 160);
}

/** Desenha o resultado de um relatório: gráfico (quando agrupado) e/ou tabela. Funciona no servidor e no navegador. */
export default function RelatorioVisual({ spec, resultado, grafico, curto = false }: { spec: Spec; resultado: Resultado; grafico?: Grafico; curto?: boolean }) {
  const tipo = grafico ?? spec.grafico;
  const fmt = formatoDe(spec);
  const grupos = resultado.grupos;

  if (resultado.total === 0) {
    return <p className="rounded-xl bg-surface-soft px-4 py-8 text-center text-[12.5px] text-ink-soft">Nenhum registro com esse recorte. Tente um período maior ou tire algum filtro.</p>;
  }

  const tabela = (
    <div className="overflow-x-auto">
      <table className="table-clean min-w-[320px]">
        <thead>
          <tr>
            {resultado.colunas.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {resultado.linhas.slice(0, curto ? 5 : 60).map((l, i) => (
            <tr key={i}>
              {l.map((v, j) => (
                <td key={j}>{valorCelula(v, resultado.colunas[j])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (!grupos || tipo === "tabela") return tabela;

  return (
    <div className="flex flex-col gap-3">
      {tipo === "pizza" ? (
        <DonutChart fatias={grupos.slice(0, 6)} formato={fmt} centro={{ valor: resultado.total, rotulo: "registros" }} />
      ) : tipo === "linha" ? (
        <LineAreaChart pontos={[...grupos].reverse()} formato={fmt} altura={curto ? 150 : 190} />
      ) : (
        <VBarChart itens={grupos.slice(0, curto ? 6 : 12)} formato={fmt} altura={curto ? 140 : 180} />
      )}
      {!curto && tabela}
    </div>
  );
}

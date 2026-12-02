import { CalendarCheck, MessageSquare, Sparkles, Users, Wallet, Zap } from "lucide-react";
import KpiCard from "@/components/kpi-card";
import { LineAreaChart, VBarChart } from "@/components/charts";
import FormFoto from "./form-foto";
import { PRECO_PLANO, comparar, dataBR, formatar, rotuloMes, type DadosEvolucao } from "@/lib/evolucao";

const TIPO = { marco_zero: "Ponto de partida", mensal: "Faturamento do mês", revisao: "Revisão" };

function Bloco({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: React.ReactNode }) {
  return (
    <section className="card px-5 py-4">
      <h2 className="text-[14.5px] font-extrabold">{titulo}</h2>
      {subtitulo && <p className="text-[12px] text-ink-soft">{subtitulo}</p>}
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/** Antes × hoje, o que a ivva registrou, gráficos, formulários e histórico. `tenant` só no painel da ivva. */
export default function PainelEvolucao({ dados, tenant }: { dados: DadosEvolucao; tenant?: string }) {
  const { zero, depois, linhas } = comparar(dados.fotos);
  const meses = dados.meses ?? [];
  const soma = (k: "conversas" | "respostas_ia" | "agendamentos" | "vendas" | "automacoes" | "contatos") => meses.reduce((s, m) => s + Number(m[k]), 0);
  const serie = (k: "conversas" | "agendamentos" | "vendas" | "contatos" | "automacoes") => meses.map((m) => ({ rotulo: rotuloMes(m.mes), valor: Number(m[k]) }));
  const faturamento = dados.fotos
    .filter((f) => f.numeros.faturamento !== undefined)
    .map((f) => ({ rotulo: f.tipo === "marco_zero" ? "Início" : rotuloMes(f.referencia), valor: f.numeros.faturamento }));
  const preco = PRECO_PLANO[dados.negocio.plano ?? ""] ?? 0;
  const vendasMes = Number(meses.at(-1)?.vendas ?? 0);
  const notas = meses.filter((m) => m.nota !== null);
  const avaliacoes = meses.reduce((s, m) => s + Number(m.avaliacoes), 0);
  const proxima = (() => {
    const base = [...dados.fotos].filter((f) => f.tipo !== "mensal").map((f) => f.referencia).sort().at(-1);
    if (!base) return null;
    const d = new Date(`${base}T12:00:00`);
    d.setDate(d.getDate() + 180);
    return d.toISOString().slice(0, 10);
  })();
  const zeroAberto = tenant ? true : !zero || new Date(zero.created_at).getTime() > new Date().getTime() - 30 * 86400000;
  const semNumeros = !zero || Object.keys(zero.numeros).length === 0 || zero.numeros.faturamento === undefined;
  const ultima = depois.at(-1)?.numeros ?? zero?.numeros;

  return (
    <div className="flex flex-col gap-4">
      {semNumeros && zeroAberto && (
        <section className="card border-purple/40 px-5 py-4">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-purple">Passo 1</p>
          <h2 className="font-display text-[18px] font-extrabold">{tenant ? "Ponto de partida do cliente" : "Complete o seu ponto de partida"}</h2>
          <p className="mb-3.5 text-[12.5px] text-ink-soft">Quanto mais precisa for esta foto, mais real será o resultado do seu retorno (ROI).</p>
          <FormFoto tipo="marco_zero" tenant={tenant} valores={zero?.numeros} botao="Salvar ponto de partida" />
        </section>
      )}

      <Bloco titulo="Antes × hoje" subtitulo={zero ? `Ponto de partida em ${dataBR(zero.referencia)}${proxima ? ` · próxima revisão em ${dataBR(proxima)}` : ""}` : "Aparece assim que o ponto de partida for salvo."}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-wide text-ink-faint">
              <tr>
                <th className="py-1.5 pr-3">Indicador</th>
                <th className="py-1.5 pr-3 text-right">Antes</th>
                <th className="py-1.5 pr-3 text-right">Hoje</th>
                <th className="py-1.5 text-right">Variação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {linhas.map(({ campo, antes, hoje, variacao }) => (
                <tr key={campo.id}>
                  <th scope="row" className="py-2 pr-3 font-semibold">{campo.rotulo}</th>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatar(antes, campo.formato)}</td>
                  <td className="py-2 pr-3 text-right font-bold tabular-nums">{formatar(hoje, campo.formato)}</td>
                  <td className={`py-2 text-right font-bold tabular-nums ${variacao === null || campo.id === "equipe" || campo.id === "investimento_marketing" ? "text-ink-faint" : variacao >= 0 ? "text-teal" : "text-coral"}`}>
                    {variacao === null ? "—" : `${variacao > 0 ? "+" : ""}${Math.round(variacao)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Bloco>

      <div>
        <h2 className="mb-2 text-[14.5px] font-extrabold">O que a ivva registrou nos últimos 12 meses</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <KpiCard label="Conversas atendidas" numero={soma("conversas")} icon={MessageSquare} hint={`${soma("respostas_ia")} respostas da IA`} />
          <KpiCard label="Contatos novos" numero={soma("contatos")} icon={Users} hint={`Base: ${dados.totais.contatos} (${dados.totais.leads} leads, ${dados.totais.clientes} clientes)`} />
          <KpiCard label="Agendamentos" numero={soma("agendamentos")} icon={CalendarCheck} />
          <KpiCard label="Mensagens automáticas" numero={soma("automacoes")} icon={Zap} hint="Disparos, lembretes e resgates" />
          <KpiCard label="Vendas registradas" numero={soma("vendas")} kind="brl" icon={Wallet} hint="Lançadas no Checkout" />
          <KpiCard label="Avaliações no sistema" numero={avaliacoes} icon={Sparkles} hint={notas.length ? `Nota recente: ${formatar(notas.at(-1)!.nota, "nota")}` : "Sem notas ainda"} />
        </div>
      </div>

      <Bloco titulo="Retorno sobre a mensalidade" subtitulo="Vendas lançadas na ivva neste mês comparadas ao valor do plano. Nem toda venda é causada pela ivva.">
        <div className="grid gap-3 sm:grid-cols-3">
          <KpiCard label="Vendas registradas no mês" numero={vendasMes} kind="brl" />
          <KpiCard label="Mensalidade do plano" numero={preco} kind="brl" />
          <KpiCard label="Retorno" value={preco && vendasMes ? `${(vendasMes / preco).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}x` : "—"} accent hint="Quantas vezes a mensalidade" />
        </div>
      </Bloco>

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloco titulo="Faturamento informado">
          <VBarChart itens={faturamento} formato="brl" />
        </Bloco>
        <Bloco titulo="Vendas registradas na ivva">
          <LineAreaChart pontos={serie("vendas")} formato="brl" />
        </Bloco>
        <Bloco titulo="Conversas atendidas">
          <LineAreaChart pontos={serie("conversas")} />
        </Bloco>
        <Bloco titulo="Contatos novos">
          <LineAreaChart pontos={serie("contatos")} />
        </Bloco>
        <Bloco titulo="Agendamentos">
          <VBarChart itens={serie("agendamentos")} />
        </Bloco>
        <Bloco titulo="Mensagens automáticas">
          <VBarChart itens={serie("automacoes")} />
        </Bloco>
      </div>

      {zero && (
        <>
          <Bloco titulo="Faturamento deste mês" subtitulo="Opcional, leva 10 segundos e deixa o gráfico fiel.">
            <FormFoto tipo="mensal" tenant={tenant} soFaturamento botao="Salvar o mês" />
          </Bloco>
          <details className="card px-5 py-4">
            <summary className="cursor-pointer text-[14.5px] font-extrabold">Revisão de 6 meses (atualizar todos os números)</summary>
            <div className="mt-3.5">
              <FormFoto tipo="revisao" tenant={tenant} valores={ultima} botao="Salvar revisão" />
            </div>
          </details>
          {zeroAberto && !semNumeros && (
            <details className="card px-5 py-4">
              <summary className="cursor-pointer text-[14.5px] font-extrabold">Corrigir o ponto de partida</summary>
              <p className="mb-3 mt-2 text-[12px] text-ink-soft">{tenant ? "A equipe da ivva pode corrigir a qualquer momento." : "Disponível por 30 dias. Depois ele fica fechado para a comparação ser justa."}</p>
              <FormFoto tipo="marco_zero" tenant={tenant} valores={zero.numeros} botao="Salvar correção" />
            </details>
          )}
        </>
      )}

      {dados.fotos.length > 0 && (
        <Bloco titulo="Histórico">
          <ul className="divide-y divide-border text-[13px]">
            {[...dados.fotos].reverse().map((f) => (
              <li key={f.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span className="font-semibold">
                  {TIPO[f.tipo]} · {dataBR(f.referencia)}
                  {f.pela_ivva ? " · preenchido pela ivva" : ""}
                </span>
                <span className="tabular-nums text-ink-soft">Faturamento: {formatar(f.numeros.faturamento, "brl")}</span>
                {f.observacao && <span className="w-full text-[12px] text-ink-faint">{f.observacao}</span>}
              </li>
            ))}
          </ul>
        </Bloco>
      )}
    </div>
  );
}

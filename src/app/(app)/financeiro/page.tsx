import Link from "next/link";
import { redirect } from "next/navigation";
import { Trash2, Wallet } from "lucide-react";
import Guia from "@/components/guia";
import PageHeader from "@/components/page-header";
import KpiCard from "@/components/kpi-card";
import Destaque, { BOTAO_CLARO, BOTAO_VIDRO } from "@/components/destaque";
import ColunasDuplas from "@/components/colunas-duplas";
import BaixarCsv from "@/components/baixar-csv";
import CopiarBotao from "@/components/copiar-botao";
import { createClient } from "@/lib/supabase/server";
import { formatarDataCurta, hojeSP } from "@/lib/crm-tarefas";
import { MODELO_LANCAMENTOS } from "@/lib/financeiro";
import TrazerLancamentos from "./trazer";
import NovaConta from "./nova-conta";
import Conciliacao, { type Registro } from "./conciliacao";
import { apagarConta, marcarConta } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Financeiro" };

const ABAS = [
  ["caixa", "Fluxo de caixa"],
  ["pagar", "A pagar"],
  ["receber", "A receber"],
  ["resultado", "Resultado (DRE)"],
  ["banco", "Conciliação"],
  ["cobranca", "Cobrança"],
  ["recuperar", "Recuperar vendas"],
] as const;

type Conta = { id: string; tipo: "pagar" | "receber"; descricao: string; categoria: string | null; valor: number; vencimento: string; pago_em: string | null };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const curto = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : Math.round(n).toLocaleString("pt-BR"));
const diaSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const somarDias = (dia: string, n: number) => new Date(new Date(`${dia}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const soma = (l: { valor: number }[]) => l.reduce((s, x) => s + x.valor, 0);

export default async function FinanceiroPage(props: { searchParams: Promise<{ aba?: string }> }) {
  const { aba: pedida } = await props.searchParams;
  const aba = ABAS.some(([id]) => id === pedida) ? (pedida as (typeof ABAS)[number][0]) : "caixa";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, tenants(nome)").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  const negocio = (perfil.tenants as unknown as { nome: string } | null)?.nome ?? "";

  const hoje = hojeSP();
  const [ano, numeroMes] = hoje.split("-").map(Number);
  const meses = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(ano, numeroMes - 6 + i, 1)).toISOString().slice(0, 7));
  const [{ data: contasBrutas }, { data: pagosBrutos }, { data: parados }] = await Promise.all([
    supabase.from("fin_contas").select("id, tipo, descricao, categoria, valor, vencimento, pago_em").order("vencimento").limit(3000),
    supabase.from("payments").select("valor_total, forma_pagamento, created_at, contacts(nome)").gte("created_at", `${meses[0]}-01T00:00:00-03:00`).order("created_at", { ascending: false }).limit(5000),
    supabase.from("pedidos").select("id, numero, valor, criado_em, conversation_id, contacts(nome)").eq("status", "aguardando_pagamento").order("criado_em", { ascending: false }).limit(50),
  ]);
  const contas = ((contasBrutas ?? []) as Conta[]).map((c) => ({ ...c, valor: Number(c.valor) }));
  const pagos = (pagosBrutos ?? []).map((p) => ({ valor: Number(p.valor_total ?? 0), dia: diaSP(p.created_at), forma: p.forma_pagamento as string, nome: (p.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente" }));

  const entradas = [
    ...pagos.map((p) => ({ valor: p.valor, dia: p.dia, categoria: "Vendas no Checkout" })),
    ...contas.filter((c) => c.tipo === "receber" && c.pago_em).map((c) => ({ valor: c.valor, dia: c.pago_em!, categoria: c.categoria || "Outras receitas" })),
  ];
  const saidas = contas.filter((c) => c.tipo === "pagar" && c.pago_em).map((c) => ({ valor: c.valor, dia: c.pago_em!, categoria: c.categoria || "Sem categoria" }));
  const doMes = (l: { valor: number; dia: string }[], m = hoje.slice(0, 7)) => soma(l.filter((x) => x.dia.startsWith(m)));
  const aPagar = contas.filter((c) => c.tipo === "pagar" && !c.pago_em);
  const aReceber = contas.filter((c) => c.tipo === "receber" && !c.pago_em);
  const atrasadas = (l: Conta[]) => l.filter((c) => c.vencimento < hoje).length;

  const grafico = meses.map((m) => ({ rotulo: new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", ""), a: doMes(entradas, m), b: doMes(saidas, m) }));
  const desde90 = somarDias(hoje, -90);
  const entrou90 = soma(entradas.filter((x) => x.dia >= desde90));
  const saiu90 = soma(saidas.filter((x) => x.dia >= desde90));
  const projecao = [30, 60, 90].map((d) => {
    const ate = somarDias(hoje, d);
    return {
      d,
      agendado: soma(aReceber.filter((c) => c.vencimento <= ate)) - soma(aPagar.filter((c) => c.vencimento <= ate)),
      ritmo: ((entrou90 - saiu90) / 90) * d,
      baixo: ((entrou90 * 0.7 - saiu90) / 90) * d,
    };
  });

  const porCategoria = (l: { valor: number; dia: string; categoria: string }[]) => {
    const m = new Map<string, number>();
    for (const x of l.filter((x) => x.dia >= somarDias(hoje, -30))) m.set(x.categoria, (m.get(x.categoria) ?? 0) + x.valor);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const receitas = porCategoria(entradas);
  const despesas = porCategoria(saidas);
  const totalR = receitas.reduce((s, x) => s + x[1], 0);
  const totalD = despesas.reduce((s, x) => s + x[1], 0);
  const numero = (v: number) => v.toFixed(2).replace(".", ",");
  const dre = [
    "linha;valor (ultimos 30 dias)",
    ...receitas.map(([c, v]) => `Receita - ${c.replace(/;/g, ",")};${numero(v)}`),
    ...despesas.map(([c, v]) => `Despesa - ${c.replace(/;/g, ",")};-${numero(v)}`),
    `Resultado;${numero(totalR - totalD)}`,
  ].join("\r\n");

  const registros: Registro[] = [
    ...contas.map((c) => ({ id: c.pago_em ? null : c.id, descricao: c.descricao, valor: c.valor, data: c.pago_em ?? c.vencimento, sinal: (c.tipo === "pagar" ? -1 : 1) as 1 | -1 })),
    ...pagos.filter((p) => p.dia >= desde90 && p.forma !== "dinheiro").map((p) => ({ id: null, descricao: `Venda no Checkout · ${p.nome}`, valor: p.valor, data: p.dia, sinal: 1 as const })),
  ];

  const lista = (tipo: "pagar" | "receber") => {
    const l = contas.filter((c) => c.tipo === tipo);
    const mostrar = [...l.filter((c) => !c.pago_em), ...l.filter((c) => c.pago_em).slice(-20).reverse()];
    return (
      <div className="card px-5 py-4">
        <NovaConta tipo={tipo} hoje={hoje} />
        {mostrar.length === 0 ? (
          <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">{tipo === "pagar" ? "Nenhuma conta a pagar lançada." : "Nada a receber lançado."}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {mostrar.map((c) => {
              const atrasada = !c.pago_em && c.vencimento < hoje;
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold">{c.descricao} · {brl(c.valor)}</p>
                    <p className={`text-[12px] ${atrasada ? "font-bold text-coral" : "text-ink-soft"}`}>
                      {c.categoria ? `${c.categoria} · ` : ""}vence {formatarDataCurta(c.vencimento)}
                      {atrasada ? " · atrasada" : ""}
                      {c.pago_em ? ` · ${tipo === "pagar" ? "paga" : "recebida"} em ${formatarDataCurta(c.pago_em)}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <form action={marcarConta}>
                      <input type="hidden" name="id" value={c.id} />
                      {c.pago_em && <input type="hidden" name="desfazer" value="1" />}
                      <button className={`btn btn-sm ${c.pago_em ? "btn-ghost" : "btn-primary"}`}>{c.pago_em ? "Desfazer baixa" : tipo === "pagar" ? "Marcar paga" : "Recebido"}</button>
                    </form>
                    <form action={apagarConta}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className="btn btn-ghost btn-sm" aria-label={`Apagar ${c.descricao}`}><Trash2 size={13} /></button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  const cobraveis = aReceber.filter((c) => c.vencimento <= somarDias(hoje, 3));
  const mensagem = (c: Conta) => {
    const quando = c.vencimento.split("-").reverse().join("/");
    if (c.vencimento > hoje) return `Oi! Aqui é da ${negocio}. Passando para lembrar do pagamento de ${brl(c.valor)} que vence em ${quando}. Qualquer dúvida, é só chamar.`;
    if (c.vencimento === hoje) return `Oi! Aqui é da ${negocio}. O pagamento de ${brl(c.valor)} vence hoje. Posso te ajudar com algo?`;
    return `Oi! Aqui é da ${negocio}. Não localizamos o pagamento de ${brl(c.valor)} com vencimento em ${quando}. Se já pagou, pode me enviar o comprovante?`;
  };

  return (
    <div>
      <PageHeader icon={Wallet} title="Financeiro" subtitle="Dinheiro que entra, que sai e o que precisa de ação." />
      <nav aria-label="Partes do financeiro" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {ABAS.map(([id, nome]) => (
          <Link key={id} href={`/financeiro?aba=${id}`} aria-current={aba === id ? "page" : undefined} className={`btn btn-sm whitespace-nowrap ${aba === id ? "btn-primary" : "btn-secondary"}`}>{nome}</Link>
        ))}
        <Link href="/checkout" className="btn btn-sm btn-ghost whitespace-nowrap">Checkout →</Link>
      </nav>

      {aba === "caixa" && (
        <>
          <Destaque olho="Financeiro" titulo="Fluxo de caixa" realce="sem susto" texto="Mostra o que entrou, o que vai entrar e o que vai sair. Ele só é confiável com as informações em dia." motivos={[{ icone: "👀", forte: "Enxergar", texto: "quanto entrou de verdade" }, { icone: "⏰", forte: "Prever", texto: "o aperto antes dele chegar" }, { icone: "🎯", forte: "Decidir", texto: "preço, compra e investimento" }]}>
            <Link href="/financeiro?aba=pagar" className={BOTAO_CLARO}>＋ Conta a pagar</Link>
            <Link href="/financeiro?aba=receber" className={BOTAO_VIDRO}>Ver a receber</Link>
            <BaixarCsv nome="modelo-financeiro-ivva.csv" conteudo={MODELO_LANCAMENTOS} rotulo="Planilha modelo" className={BOTAO_VIDRO} />
          </Destaque>
          <Guia id="caixa" titulo="Como manter atualizado" texto="Três informações bastam. Escolha o jeito mais fácil para você." passos={[{ titulo: "Entradas", texto: "Vendas do Checkout, planilha ou a Ivva organizando suas anotações." }, { titulo: "Saídas", texto: "Contas em A pagar, inclusive pela linha digitável do boleto." }, { titulo: "A receber", texto: "Vendas a prazo, com data de vencimento." }]} />
          <TrazerLancamentos />
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <KpiCard label="Entrou no mês" value={brl(doMes(entradas))} href="/financeiro?aba=resultado" acao="Ver resultado" />
            <KpiCard label="Saiu no mês" value={brl(doMes(saidas))} href="/financeiro?aba=pagar" acao="Ver contas" />
            <KpiCard label="A receber" value={brl(soma(aReceber))} hint={atrasadas(aReceber) ? `${atrasadas(aReceber)} atrasada(s)` : undefined} href="/financeiro?aba=receber" acao="Abrir" />
            <KpiCard label="A pagar" value={brl(soma(aPagar))} hint={atrasadas(aPagar) ? `${atrasadas(aPagar)} atrasada(s)` : undefined} href="/financeiro?aba=pagar" acao="Abrir" accent={atrasadas(aPagar) > 0} />
          </div>
          <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
            <section className="card px-5 py-4">
              <p className="text-[14px] font-bold">Entradas e saídas</p>
              <p className="mb-3 text-[12px] text-ink-faint">Últimos 6 meses.</p>
              <ColunasDuplas dados={grafico} formato={curto} nomes={["Entrou", "Saiu"]} />
            </section>
            <section className="card px-5 py-4">
              <p className="text-[14px] font-bold">Projeção</p>
              <p className="mb-2 text-[12px] text-ink-faint">Estimativa pelo ritmo dos últimos 90 dias e pelas contas lançadas. Não é garantia.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="text-[12px] text-ink-faint"><tr><th className="py-1">Prazo</th><th>Contas lançadas</th><th>No ritmo atual</th><th>Se vender 30% menos</th></tr></thead>
                  <tbody>
                    {projecao.map((p) => (
                      <tr key={p.d} className="border-t border-border tabular-nums">
                        <td className="py-2 font-bold">{p.d} dias</td>
                        <td className={p.agendado < 0 ? "text-coral" : ""}>{brl(p.agendado)}</td>
                        <td className={p.ritmo < 0 ? "text-coral" : ""}>{brl(p.ritmo)}</td>
                        <td className={p.baixo < 0 ? "text-coral" : ""}>{brl(p.baixo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}

      {aba === "pagar" && lista("pagar")}
      {aba === "receber" && lista("receber")}

      {aba === "resultado" && (
        <div className="card px-5 py-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-bold">Resultado dos últimos 30 dias</p>
            <BaixarCsv nome="resultado-30-dias.csv" conteudo={dre} rotulo="Arquivo para o contador" />
          </div>
          <table className="w-full text-[13px]">
            <tbody>
              {receitas.map(([c, v]) => <tr key={`r${c}`} className="border-t border-border"><td className="py-2">{c}</td><td className="text-right tabular-nums text-teal">{brl(v)}</td></tr>)}
              <tr className="border-t border-border font-bold"><td className="py-2">Total de receitas</td><td className="text-right tabular-nums">{brl(totalR)}</td></tr>
              {despesas.map(([c, v]) => <tr key={`d${c}`} className="border-t border-border"><td className="py-2">{c}</td><td className="text-right tabular-nums text-coral">− {brl(v)}</td></tr>)}
              <tr className="border-t border-border font-bold"><td className="py-2">Total de despesas pagas</td><td className="text-right tabular-nums">− {brl(totalD)}</td></tr>
              <tr className="border-t-2 border-purple text-[15px] font-extrabold"><td className="py-2.5">Resultado</td><td className={`text-right tabular-nums ${totalR - totalD < 0 ? "text-coral" : "text-teal"}`}>{brl(totalR - totalD)}</td></tr>
            </tbody>
          </table>
          {despesas.length === 0 && <p className="mt-2 text-[12.5px] text-ink-soft">Sem despesas pagas lançadas: o resultado mostra só as receitas. Lance em A pagar.</p>}
        </div>
      )}

      {aba === "banco" && <div className="card px-5 py-4"><Conciliacao registros={registros} /></div>}

      {aba === "cobranca" && (
        <div className="card px-5 py-4">
          <p className="text-[14px] font-bold">Quem cobrar agora</p>
          <p className="mb-3 text-[12.5px] text-ink-soft">Vencidas, vencendo hoje e nos próximos 3 dias. A ivva prepara o texto e quem envia é você. Nada é enviado sozinho.</p>
          {cobraveis.length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Nada para cobrar. Lance as vendas a prazo em A receber.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {cobraveis.map((c) => (
                <li key={c.id} className="rounded-[10px] border border-border px-4 py-3">
                  <p className="text-[13.5px] font-semibold">{c.descricao} · {brl(c.valor)} · <span className={c.vencimento < hoje ? "text-coral" : "text-ink-soft"}>vence {formatarDataCurta(c.vencimento)}</span></p>
                  <p className="mt-1 rounded-lg bg-surface-soft px-3 py-2 text-[12.5px]">{mensagem(c)}</p>
                  <div className="mt-2"><CopiarBotao texto={mensagem(c)} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {aba === "recuperar" && (
        <div className="card px-5 py-4">
          <p className="text-[14px] font-bold">Pedidos esperando pagamento</p>
          <p className="mb-3 text-[12.5px] text-ink-soft">Quem começou a comprar e ainda não pagou. Um recado educado costuma recuperar a venda.</p>
          {(parados ?? []).length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Nenhum pagamento parado agora.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {(parados ?? []).map((p) => {
                const nome = (p.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente";
                const texto = `Oi, ${nome.split(" ")[0]}! Aqui é da ${negocio}. Seu pedido nº ${p.numero} está reservado, falta só o pagamento. Posso te ajudar a concluir?`;
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border px-4 py-3">
                    <p className="text-[13.5px] font-semibold">{nome} · pedido {p.numero} · {brl(Number(p.valor ?? 0))}</p>
                    <div className="flex gap-2">
                      <CopiarBotao texto={texto} />
                      {p.conversation_id && <Link href={`/conversas/${p.conversation_id}`} className="btn btn-primary btn-sm">Abrir conversa</Link>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

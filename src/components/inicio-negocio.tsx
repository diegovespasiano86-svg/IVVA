import Link from "next/link";
import { CalendarClock, ClipboardCheck, MessageSquare, UserRoundSearch } from "lucide-react";
import Barras from "@/components/barras";
import { VBarChart } from "@/components/charts";
import CountUp from "@/components/count-up";
import { createClient } from "@/lib/supabase/server";
import { carregarAtendimento } from "@/components/atendimento-agora";
import { formatarDuracao } from "@/lib/relatorios";
import type { TipoNegocio } from "@/lib/tipo-negocio";

const FUSO = "America/Sao_Paulo";
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const nomeDe = (c: unknown) => (c as { nome: string } | null)?.nome ?? "Contato";
type Item = { nome?: string; servico?: string; tipo?: string; qtd?: number; quantidade?: number };

function ultimosMeses(n: number) {
  const [a, m] = new Date().toLocaleDateString("en-CA", { timeZone: FUSO }).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(a, m - n + i, 1)).toISOString().slice(0, 7));
}
const rotuloMes = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "");
const mesDe = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: FUSO }).slice(0, 7);
const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([rotulo, valor]) => ({ rotulo, valor }));

function Cartao({ titulo, sub, href, acao, children }: { titulo: string; sub: string; href?: string; acao?: string; children: React.ReactNode }) {
  return (
    <section className="card px-5 py-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-[14px] font-bold">{titulo}</p>
          <p className="text-[12px] text-ink-faint">{sub}</p>
        </div>
        {href && <Link href={href} className="btn btn-secondary btn-sm shrink-0">{acao} →</Link>}
      </div>
      {children}
    </section>
  );
}

/** As três ações do dia, no topo do Início. */
export async function AcoesDoDia({ tipo, esperando }: { tipo: TipoNegocio; esperando: number }) {
  const supabase = await createClient();
  const produtos = tipo !== "servicos";
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: FUSO });
  const [{ count: aceite }, { count: agendaHoje }, { count: chamar }, atendimento] = await Promise.all([
    supabase.from("pedidos").select("id", { count: "exact", head: true }).eq("status", "novo"),
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("status", "agendado").gte("data_hora", `${hoje}T00:00:00-03:00`).lte("data_hora", `${hoje}T23:59:59-03:00`),
    supabase.from("outreach_tasks").select("id", { count: "exact", head: true }).eq("status", "pendente"),
    carregarAtendimento().catch(() => null),
  ]);
  // A mesma conta do bloco "Atendimento agora": quem a equipe precisa atender OU quem ficou sem resposta há mais de 5 min.
  const espera = Math.max(esperando, atendimento?.semResposta ?? 0);
  const cartoes = [
    { n: espera, titulo: "Responder quem está esperando", sub: espera ? `${espera === 1 ? "1 pessoa espera" : `${espera} pessoas esperam`}${atendimento?.maiorEspera ? ` · maior espera ${formatarDuracao(atendimento.maiorEspera)}` : ""}` : "Ninguém esperando", href: "/conversas", Icon: MessageSquare, cor: "from-[#ff6b5b] to-[#ff9a8d]" },
    produtos
      ? { n: aceite ?? 0, titulo: "Aceitar pedidos", sub: "O cliente aguarda a confirmação", href: "/pedidos", Icon: ClipboardCheck, cor: "from-[#e8a33d] to-[#f2c46d]" }
      : { n: agendaHoje ?? 0, titulo: "Conferir a agenda de hoje", sub: "Horários marcados para hoje", href: "/calendario", Icon: CalendarClock, cor: "from-[#e8a33d] to-[#f2c46d]" },
    { n: chamar ?? 0, titulo: "Chamar de volta", sub: "Oportunidades esperando contato", href: "/tarefas", Icon: UserRoundSearch, cor: "from-[#2fbf9f] to-[#6fd8c0]" },
  ];
  return (
    <div className="mb-4 grid gap-3.5 md:grid-cols-3">
      {cartoes.map((c, i) => (
        <Link key={c.titulo} href={c.href} className="card card-lift flex items-center gap-3.5 px-4 py-4">
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white ${c.cor}`}><c.Icon size={22} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-bold leading-tight">{c.titulo}</span>
            <span className="block text-[12px] text-ink-soft">{c.sub}</span>
          </span>
          <span className="text-right">
            <span className="block text-[10.5px] font-bold text-ink-faint">{i + 1}º</span>
            <span className="font-display text-[26px] font-extrabold leading-none tabular-nums"><CountUp value={c.n} kind="int" /></span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** Gráficos e rankings conforme o que o negócio vende: produtos, serviços ou os dois. */
export default async function GraficosDoNegocio({ tipo, ehDono }: { tipo: TipoNegocio; ehDono: boolean }) {
  const supabase = await createClient();
  const produtos = tipo !== "servicos";
  const servicos = tipo !== "produtos";
  const meses = ultimosMeses(6);
  const inicio = `${meses[0]}-01T00:00:00-03:00`;
  const agora = new Date().toISOString();

  const [{ data: pedidos }, { data: agenda }, { data: pagos }, { data: andamento }, { count: semResposta }] = await Promise.all([
    supabase.from("pedidos").select("itens, criado_em, status, tipo").gte("criado_em", inicio).not("status", "in", "(cancelado,recusado)").limit(5000),
    supabase.from("appointments").select("servico, data_hora").gte("data_hora", inicio).lte("data_hora", agora).neq("status", "cancelado").limit(5000),
    ehDono ? supabase.from("payments").select("valor_total, itens, created_at").gte("created_at", inicio).limit(5000) : Promise.resolve({ data: [] as { valor_total: number; itens: unknown; created_at: string }[] }),
    supabase.from("pedidos").select("id, numero, valor, status, entrega_tipo, contacts(nome)").in("status", ["novo", "em_preparo", "pronto"]).order("criado_em", { ascending: true }).limit(6),
    supabase.from("knowledge_base_sugestoes").select("id", { count: "exact", head: true }).eq("confirmado", false),
  ]);

  const rankProdutos = new Map<string, number>();
  const somar = (itens: unknown) => {
    for (const i of Array.isArray(itens) ? (itens as Item[]) : []) {
      if (i.tipo === "servico" || !i.nome) continue;
      rankProdutos.set(i.nome, (rankProdutos.get(i.nome) ?? 0) + Number(i.qtd ?? i.quantidade ?? 1));
    }
  };
  (pedidos ?? []).filter((p) => p.tipo !== "orcamento").forEach((p) => somar(p.itens));
  (pagos ?? []).forEach((p) => somar(p.itens));
  const rankServicos = new Map<string, number>();
  for (const a of agenda ?? []) if (a.servico?.trim()) rankServicos.set(a.servico.trim(), (rankServicos.get(a.servico.trim()) ?? 0) + 1);

  const porMes = (datas: string[]) => meses.map((m) => ({ rotulo: rotuloMes(m), valor: datas.filter((d) => mesDe(d) === m).length }));
  const faturamento = meses.map((m) => ({ rotulo: rotuloMes(m), valor: (pagos ?? []).filter((p) => mesDe(p.created_at) === m).reduce((s, p) => s + Number(p.valor_total ?? 0), 0) }));

  const ideias = [
    ...(semResposta ? [{ texto: `${semResposta} pergunta(s) esperando você ensinar o robô.`, href: "/base-conhecimento", acao: "Ensinar" }] : []),
    { texto: "Chame quem já comprou e está há tempo sem voltar.", href: "/tarefas", acao: "Criar oportunidade" },
    { texto: "Planeje os posts das datas comemorativas do mês.", href: "/campanhas/posts", acao: "Abrir calendário" },
  ];

  return (
    <div className="mt-3.5 flex flex-col gap-3.5">
      <div className="grid gap-3.5 lg:grid-cols-2">
        {produtos && (
          <Cartao titulo="Número de vendas" sub="Pedidos de produtos por mês" href="/pedidos" acao="Pedidos">
            <VBarChart itens={porMes((pedidos ?? []).filter((p) => p.tipo !== "orcamento").map((p) => p.criado_em))} />
          </Cartao>
        )}
        {servicos && (
          <Cartao titulo="Número de agendamentos" sub="Atendimentos marcados por mês" href="/calendario" acao="Agenda">
            <VBarChart itens={porMes((agenda ?? []).map((a) => a.data_hora))} />
          </Cartao>
        )}
        {produtos && (
          <Cartao titulo="Produtos mais vendidos" sub="Ranking por quantidade, 6 meses" href="/catalogo" acao="Catálogo">
            <Barras itens={top(rankProdutos)} formato="numero" vazio="Ainda sem vendas de produtos registradas." />
          </Cartao>
        )}
        {servicos && (
          <Cartao titulo="Serviços mais pedidos" sub="Ranking por agendamentos, 6 meses" href="/calendario" acao="Agenda">
            <Barras itens={top(rankServicos)} formato="numero" vazio="Ainda sem atendimentos registrados." />
          </Cartao>
        )}
        {ehDono && (
          <Cartao titulo="Vendas por mês" sub="Faturamento registrado no Checkout" href="/financeiro" acao="Financeiro">
            <VBarChart itens={faturamento} formato="brl" />
          </Cartao>
        )}
        <Cartao titulo="A Ivva sugere" sub="Ideias para hoje">
          <ul className="flex flex-col gap-2">
            {ideias.map((i) => (
              <li key={i.href} className="flex items-center justify-between gap-3 rounded-[10px] border border-border px-4 py-2.5 text-[13px]">
                <span>{i.texto}</span>
                <Link href={i.href} className="btn btn-secondary btn-sm shrink-0">{i.acao}</Link>
              </li>
            ))}
          </ul>
        </Cartao>
        {produtos && (
          <Cartao titulo="Pedidos em andamento" sub="O que ainda vai sair" href="/pedidos" acao="Abrir fila">
            {(andamento ?? []).length === 0 ? (
              <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Nenhum pedido em andamento.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {(andamento ?? []).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 rounded-[10px] border border-border px-4 py-2.5 text-[13px]">
                    <span className="min-w-0 truncate font-semibold">#{p.numero} · {nomeDe(p.contacts)}<span className="font-medium text-ink-soft"> · {p.entrega_tipo === "entrega" ? "entrega" : "retirada"}</span></span>
                    <span className="shrink-0 text-ink-soft">{brl(Number(p.valor ?? 0))}</span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        )}
      </div>
    </div>
  );
}

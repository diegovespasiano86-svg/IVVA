import Link from "next/link";
import KpiCard from "@/components/kpi-card";
import { createClient } from "@/lib/supabase/server";
import type { TipoNegocio } from "@/lib/tipo-negocio";

const FUSO = "America/Sao_Paulo";
type TipoEv = "servico" | "entrega" | "retirada";
const TIPO_EV: Record<TipoEv, [string, string, string]> = { servico: ["📅", "Serviço", "#6d5be0"], entrega: ["🛵", "Entrega", "#b26a00"], retirada: ["🛍️", "Retirada", "#0b7a64"] };
type Ev = { id: string; tipo: TipoEv; dia: string; hora: string; cliente: string; item: string; quem: string; st: string; robo: boolean; href: string };

const diaSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: FUSO });
const horaSP = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
const nomeDia = (d: string) => `${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(`${d}T12:00:00`).getDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Agenda aprovada no MVP: o que você quer ver (serviço, entrega, retirada), atalhos e os próximos 6 dias. */
export async function SemanaAgenda({ tipo, ver, pessoa, soProf, profissionais, agora }: {
  tipo: TipoNegocio;
  ver?: string;
  pessoa?: string | null;
  /** quando preenchido, só os horários deste profissional */
  soProf: string | null;
  profissionais: { id: string; nome: string; cor: string }[];
  agora: number;
}) {
  const supabase = await createClient();
  const hoje = new Date(agora).toLocaleDateString("en-CA", { timeZone: FUSO });
  const fim = new Date(agora + 6 * 86400000).toISOString();
  const temServ = tipo !== "produtos";
  const temProd = tipo !== "servicos";
  const prof = soProf ?? (pessoa && profissionais.some((p) => p.id === pessoa) ? pessoa : null);

  let ags = supabase.from("appointments").select("id, data_hora, servico, status, origem, confirmado_em, professional_id, contacts(nome), professionals(nome)").neq("status", "cancelado").gte("data_hora", `${hoje}T00:00:00-03:00`).lte("data_hora", fim).order("data_hora").limit(300);
  if (prof) ags = ags.eq("professional_id", prof);
  const [{ data: agenda }, { data: pedidos }, { count: naEspera }] = await Promise.all([
    temServ ? ags : Promise.resolve({ data: [] as never[] }),
    temProd && !soProf
      ? supabase.from("pedidos").select("id, numero, status, entrega_tipo, para_quando, criado_em, origem, endereco, contacts(nome)").in("status", ["novo", "em_preparo", "pronto"]).order("criado_em").limit(200)
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("waitlist").select("id", { count: "exact", head: true }).in("status", ["aguardando", "avisado"]),
  ]);

  const todos: Ev[] = [
    ...(agenda ?? []).map((a) => ({
      id: a.id as string, tipo: "servico" as const, dia: diaSP(a.data_hora), hora: horaSP(a.data_hora),
      cliente: (a.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente", item: (a.servico as string | null) ?? "Horário marcado",
      quem: (a.professionals as unknown as { nome: string } | null)?.nome ?? "—", st: a.status === "concluido" ? "Concluído" : a.confirmado_em ? "Confirmado" : "A confirmar", robo: a.origem === "ia", href: "#agenda",
    })),
    ...(pedidos ?? []).map((p) => {
      const quando = (p.para_quando as string | null) ?? (p.criado_em as string);
      const entrega = p.entrega_tipo === "entrega";
      return {
        id: p.id as string, tipo: (entrega ? "entrega" : "retirada") as TipoEv, dia: diaSP(quando) < hoje ? hoje : diaSP(quando), hora: horaSP(quando),
        cliente: (p.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente", item: entrega ? `Pedido #${p.numero}${p.endereco ? ` · ${p.endereco}` : ""}` : `Pedido #${p.numero}`,
        quem: "Equipe", st: p.status === "novo" ? "A aceitar" : p.status === "pronto" ? "Pronto" : "Em preparo", robo: p.origem === "robo" || p.origem === "ia", href: "/pedidos",
      };
    }),
  ];

  const abas: [string, string][] = tipo === "produtos" ? [["tudo", "Tudo"], ["entrega", "🛵 Entregas"], ["retirada", "🛍️ Retiradas"]] : tipo === "servicos" ? [["tudo", "Todos os horários"]] : [["tudo", "Tudo"], ["servico", "📅 Serviços marcados"], ["entrega", "🛵 Entregas"], ["retirada", "🛍️ Retiradas"]];
  const atual = ver && abas.some((a) => a[0] === ver) ? ver : "tudo";
  const lista = todos.filter((x) => atual === "tudo" || x.tipo === atual);
  const dias = [0, 1, 2, 3, 4, 5].map((n) => new Date(agora + n * 86400000).toLocaleDateString("en-CA", { timeZone: FUSO }));
  const horas = [...new Set(lista.filter((x) => dias.includes(x.dia)).map((x) => x.hora))].sort();
  const deHoje = todos.filter((x) => x.dia === hoje);
  const prox = deHoje.find((x) => x.st !== "Concluído");
  const link = (o: { ver?: string; pessoa?: string | null }) => {
    const q = new URLSearchParams();
    const v = o.ver ?? atual;
    const p = o.pessoa === undefined ? pessoa : o.pessoa;
    if (v !== "tudo") q.set("ver", v);
    if (p) q.set("pessoa", p);
    const s = q.toString();
    return `/calendario${s ? `?${s}` : ""}#semana`;
  };
  const mostrando = atual === "tudo" ? (tipo === "produtos" ? "entregas e retiradas" : tipo === "servicos" ? "todos os horários" : "serviços, entregas e retiradas") : (abas.find((a) => a[0] === atual)?.[1] ?? "").replace(/^\S+ /, "").toLowerCase();

  return (
    <>
      <section id="semana" className="card mb-4 scroll-mt-20 px-5 py-4">
        <p className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">O que você quer ver</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tipo de compromisso">
          {abas.map(([k, t]) => (
            <Link key={k} href={link({ ver: k })} aria-pressed={atual === k} className={`rounded-[13px] border-[1.5px] px-4 py-2 text-[13px] font-extrabold ${atual === k ? "border-transparent bg-[linear-gradient(100deg,#0a7f69,#6d5be0)] text-white" : "border-border bg-surface"}`}>
              {t}
              <em className="ml-2 rounded-full bg-black/10 px-1.5 text-[11px] not-italic">{todos.filter((x) => (k === "tudo" || x.tipo === k) && dias.includes(x.dia)).length}</em>
            </Link>
          ))}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="flex-1"><b>Mostrando: {mostrando}</b> <span className="text-ink-faint">próximos 6 dias</span></span>
          {(Object.keys(TIPO_EV) as TipoEv[]).filter((k) => (k === "servico" ? temServ : temProd)).map((k) => (
            <span key={k} className="rounded-full px-2.5 py-0.5 font-bold" style={{ background: `${TIPO_EV[k][2]}1f`, color: TIPO_EV[k][2] }}>{TIPO_EV[k][0]} {TIPO_EV[k][1]}</span>
          ))}
        </div>
        {!soProf && profissionais.length > 1 && temServ && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
            <span className="text-ink-faint">De quem:</span>
            {[{ id: null as string | null, nome: "Todos" }, ...profissionais].map((p) => (
              <Link key={p.id ?? "todos"} href={link({ pessoa: p.id })} aria-pressed={prof === p.id} className={`rounded-full border px-2.5 py-0.5 font-bold ${prof === p.id ? "border-purple bg-purple/10 text-purple" : "border-border text-ink-soft"}`}>{p.nome}</Link>
            ))}
          </div>
        )}
      </section>

      <div className="mb-4 grid grid-cols-2 gap-3.5 md:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
        <KpiCard label="📍 Hoje" numero={deHoje.length} hint={prox ? `Próximo às ${prox.hora}` : "Dia livre"} href={link({ ver: "tudo" })} acao="Ver tudo" />
        {temProd && <KpiCard label="🛵 Entregas pendentes" numero={todos.filter((x) => x.tipo === "entrega").length} hint="A sair nos próximos dias" href={link({ ver: "entrega" })} acao="Ver entregas" />}
        {temProd && <KpiCard label="🛍️ Retiradas pendentes" numero={todos.filter((x) => x.tipo === "retirada").length} hint="O cliente vem buscar" href={link({ ver: "retirada" })} acao="Ver retiradas" />}
        {temServ && <KpiCard label="✅ A confirmar" numero={todos.filter((x) => x.tipo === "servico" && x.st === "A confirmar").length} hint="Sem confirmação do cliente" href="/pedidos#confirmar" acao="Confirmar" />}
        {temServ && <KpiCard label="🕒 Lista de espera" numero={naEspera ?? 0} hint="Avisados se alguém cancelar" href="#espera" acao="Ver a fila" />}
        <KpiCard label="🤖 Marcados pelo robô" numero={todos.filter((x) => x.robo).length} hint="Nos próximos 6 dias" href="/conversas" acao="Ver conversas" />
      </div>

      <section className="card mb-4 overflow-x-auto px-3 py-3">
        {horas.length === 0 ? (
          <p className="px-2 py-6 text-center text-[13px] text-ink-faint">Nada marcado nos próximos 6 dias neste filtro.</p>
        ) : (
          <div className="grid min-w-[860px] gap-1.5 text-[12px]" style={{ gridTemplateColumns: `60px repeat(${dias.length}, minmax(130px, 1fr))` }}>
            <div />
            {dias.map((d) => (
              <div key={d} className={`px-1 py-1 ${d === hoje ? "border-t-[3px] border-purple" : ""}`}>
                <b className="capitalize">{nomeDia(d)}</b>
                <small className="block text-ink-faint">{lista.filter((x) => x.dia === d).length} compromissos</small>
              </div>
            ))}
            {horas.flatMap((h) => [
              <div key={h} className="border-t border-border pt-1.5 font-bold">{h}</div>,
              ...dias.map((d) => (
                <div key={`${h}-${d}`} className="flex flex-col gap-1 border-t border-border pt-1.5">
                  {lista.filter((x) => x.dia === d && x.hora === h).map((x) => (
                    <Link key={x.id} href={x.href} className="block rounded-lg border-l-4 px-2 py-1.5" style={{ borderColor: TIPO_EV[x.tipo][2], background: `${TIPO_EV[x.tipo][2]}1a` }}>
                      <em className="block text-[10px] font-extrabold uppercase not-italic tracking-wide" style={{ color: TIPO_EV[x.tipo][2] }}>{TIPO_EV[x.tipo][0]} {TIPO_EV[x.tipo][1]}</em>
                      <b>{x.cliente}</b>
                      <span className="block truncate">{x.item}</span>
                      <span className="text-[11px] text-ink-faint">{x.quem}{x.robo ? " · robô" : ""}{x.st !== "Confirmado" ? ` · ${x.st}` : ""}</span>
                    </Link>
                  ))}
                </div>
              )),
            ])}
          </div>
        )}
      </section>
    </>
  );
}

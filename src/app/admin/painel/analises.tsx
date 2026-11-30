"use client";

// Análises que ajudam a decidir: leitura do dia, tendência da semana, saúde detalhada, horários, tempos e fechamento do mês.
import type { ReactNode } from "react";
import { AJUDA, aj } from "./ajuda";
import { SINAIS, acoes, msgsEntre, pagando, preco, saude, semanas, somaCusto, teto, type Empresa, type Painel } from "./dados";
import { Box, Kpis, cor } from "./graficos";

export type Atendimento = {
  id: string;
  horas: { s: number; h: number; n: number }[];
  respostas: { q: "bot" | "humano"; n: number; min: number }[];
  sem_resposta: number;
};

type Nome = (e: Empresa) => ReactNode;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function tempo(min: number | undefined) {
  if (min === undefined) return "—";
  if (min < 1) return `${Math.max(1, Math.round(min * 60))} s`;
  if (min < 60) return `${min.toFixed(1).replace(".", ",")} min`;
  return `${(min / 60).toFixed(1).replace(".", ",")} h`;
}

export function LeituraDoDia({ p, clientes }: { p: Painel; clientes: Empresa[] }) {
  const agora = p.gerado_em;
  const frases: [string, string][] = [];
  const pagantes = clientes.filter(pagando);
  frases.push(pagantes.length
    ? ["--tl", `${plural(pagantes.length, "cliente pagando", "clientes pagando")}, somando ${brl(pagantes.reduce((t, e) => t + preco(e), 0))} por mês.`]
    : ["--am", `Ainda não há assinatura ativa. Se os ${clientes.length} clientes assinarem, são ${brl(clientes.reduce((t, e) => t + preco(e), 0))} por mês.`]);
  const parados = clientes.filter((e) => !(e.whatsapp && msgsEntre(e, agora, 0, 6).r > 0));
  frases.push(parados.length
    ? ["--cr", `${plural(parados.length, "cliente está sem o robô respondendo", "clientes estão sem o robô respondendo")} nos últimos 7 dias: ${parados.map((e) => e.nome).join(", ")}.`]
    : ["--tl", "O robô respondeu em todos os clientes nos últimos 7 dias."]);
  const urgentes = clientes.map((e) => ({ e, a: acoes(e, agora)[0] })).filter((x) => x.a).sort((a, b) => b.a.peso - a.a.peso);
  if (urgentes[0]) frases.push(["--am", `Primeira ação do dia: ${urgentes[0].e.nome}, ${urgentes[0].a.titulo.toLowerCase()} (${urgentes[0].a.porque}).`]);
  const falta = SINAIS.map(([t, f]) => ({ t, q: clientes.filter((e) => !f(e, agora)).length })).sort((a, b) => b.q - a.q)[0];
  if (falta?.q) frases.push(["--pp", `Recurso menos usado: ${falta.t}. ${plural(falta.q, "cliente ainda não usa", "clientes ainda não usam")}.`]);
  const parou = p.cadastros_parados.length + p.leads.filter((l) => !l.tenant_id && !l.admin).length;
  if (parou) frases.push(["--cyan", `${plural(parou, "pessoa interessada espera", "pessoas interessadas esperam")} contato (veja a aba Crescimento).`]);
  return (
    <div className="g">
      <Box w="w12" t="Leitura de hoje">
        <ul className="leitura">{frases.map(([c, f]) => <li key={f} style={cor(c)}>{f}</li>)}</ul>
      </Box>
    </div>
  );
}

function Variacao({ atual, antes }: { atual: number; antes: number }) {
  const d = antes ? Math.round(((atual - antes) / antes) * 100) : null;
  return (
    <>
      <b>{atual}</b>{" "}
      <span style={{ color: atual > antes ? "var(--tl)" : atual < antes ? "var(--cr)" : "var(--soft)" }}>
        {atual > antes ? "▲" : atual < antes ? "▼" : "="} {d === null ? (atual ? "novo" : "") : `${Math.abs(d)}%`}
      </span>
    </>
  );
}

export function Semana({ p, lista, nome }: { p: Painel; lista: Empresa[]; nome: Nome }) {
  const dia = (n: number) => new Date(Date.parse(p.gerado_em) - n * 86400000).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  return (
    <div className="g">
      <Box w="w12" t="Esta semana contra a anterior">
        <div className="wrap">
          <table>
            <thead><tr><th>Empresa</th><th {...aj("Mensagens recebidas", "Mensagens dos clientes finais nos últimos 7 dias completos.")}>Mensagens recebidas</th><th {...aj("Respostas do robô", "Respostas do robô nos últimos 7 dias completos.")}>Respostas do robô</th><th {...aj("Respostas da equipe", "Respostas da equipe nos últimos 7 dias completos.")}>Respostas da equipe</th><th {...aj("Saúde")}>Saúde</th></tr></thead>
            <tbody>
              {lista.map((e) => {
                const { atual: a, antes: b } = semanas(e, p.gerado_em);
                return <tr key={e.id}><td>{nome(e)}</td><td><Variacao atual={a.c} antes={b.c} /></td><td><Variacao atual={a.r} antes={b.r} /></td><td><Variacao atual={a.h} antes={b.h} /></td><td>{saude(e, p.gerado_em)}%</td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <small>De {dia(7)} a {dia(1)}, contra {dia(14)} a {dia(8)}. O dia de hoje fica de fora porque ainda não terminou.</small>
      </Box>
    </div>
  );
}

const COMO: Record<string, string> = {
  "WhatsApp": "Conectar o número em Robô > Conectar WhatsApp.",
  "Horários": "Preencher os horários de cada dia na agenda.",
  "Base": "Completar a base de conhecimento (colar e organizar ajuda).",
  "Testou": "Fazer um teste junto no simulador.",
  "Robô atende": "Conferir se o robô está ligado e fazer um primeiro atendimento.",
  "Agenda": "Marcar o primeiro horário pelo sistema.",
  "Recebe online": "Ligar a conta Asaas ou Mercado Pago.",
  "Acessou na semana": "Chamar o responsável e mostrar o painel dele.",
};

export function SaudeDetalhe({ e, agora }: { e: Empresa; agora: string }) {
  return (
    <>
      {SINAIS.map(([t, f]) => {
        const ok = f(e, agora);
        return (
          <div className="row" key={t} style={cor(ok ? "--tl" : "--cr")}>
            <span><span {...aj(t)}>{t}</span>{!ok && <small>{COMO[t]}</small>}</span><span className="v">{ok ? "✓ cumprido" : "✗ falta"}</span>
          </div>
        );
      })}
    </>
  );
}

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Mapa de horários e tempos de resposta de um conjunto de empresas. */
export function Horarios({ dados, lista }: { dados: Atendimento[]; lista: Empresa[] }) {
  const dela = dados.filter((d) => lista.some((e) => e.id === d.id));
  const horas = dela.flatMap((d) => d.horas);
  const n = (s: number, h: number) => horas.filter((x) => x.s === s && x.h === h).reduce((t, x) => t + x.n, 0);
  const total = horas.reduce((t, x) => t + x.n, 0);
  const fora = horas.filter((x) => x.s === 0 || x.s === 6 || x.h < 8 || x.h >= 18).reduce((t, x) => t + x.n, 0);
  const max = Math.max(1, ...DIAS.flatMap((_, s) => Array.from({ length: 24 }, (__, h) => n(s, h))));
  // Mediana do conjunto: média das medianas das empresas, ponderada pela quantidade de respostas.
  const resp = (q: "bot" | "humano") => {
    const l = dela.flatMap((d) => d.respostas.filter((r) => r.q === q));
    const qtd = l.reduce((t, r) => t + r.n, 0);
    return { qtd, min: qtd ? l.reduce((t, r) => t + r.min * r.n, 0) / qtd : undefined };
  };
  const bot = resp("bot"), gente = resp("humano");
  const sem = dela.reduce((t, d) => t + d.sem_resposta, 0);
  return (
    <>
      <Kpis itens={[
        ["Fora do horário comercial", total ? `${Math.round((fora / total) * 100)}%` : "—", `${fora} de ${total} mensagens`, "--pp"],
        ["Resposta do robô", tempo(bot.min), plural(bot.qtd, "resposta", "respostas"), "--tl"],
        ["Resposta da equipe", tempo(gente.min), plural(gente.qtd, "resposta", "respostas"), "--am"],
        ["Sem resposta em 24h", sem, "confira antes de cobrar", sem ? "--cr" : "--tl"],
      ]} />
      <div className="g">
        <Box w="w12" t="Quando os clientes chamam · 30 dias">
          {!total ? <p className="vazio">Ainda sem mensagens no período.</p> : (
            <div className="wrap">
              <div className="mapa">
                <span />{Array.from({ length: 24 }, (_, h) => <small key={h}>{h}h</small>)}
                {[1, 2, 3, 4, 5, 6, 0].map((s) => (
                  <div className="linha" key={s}>
                    <small>{DIAS[s]}</small>
                    {Array.from({ length: 24 }, (_, h) => { const v = n(s, h); return <i key={h} data-ajuda={`${DIAS[s]}, das ${h}h às ${h + 1}h: ${plural(v, "mensagem", "mensagens")}`} style={{ opacity: v ? 0.25 + (0.75 * v) / max : 0.07 }} />; })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Box>
      </div>
    </>
  );
}

export function TemposPorEmpresa({ dados, lista, nome }: { dados: Atendimento[]; lista: Empresa[]; nome: Nome }) {
  return (
    <div className="g">
      <Box w="w12" t="Tempo de resposta por empresa · 30 dias">
        <div className="wrap">
          <table>
            <thead><tr><th>Empresa</th><th {...aj("Resposta do robô")}>Robô</th><th {...aj("Resposta da equipe")}>Equipe</th><th {...aj("Sem resposta em 24h")}>Sem resposta em 24h</th></tr></thead>
            <tbody>
              {lista.map((e) => {
                const d = dados.find((x) => x.id === e.id);
                const r = (q: "bot" | "humano") => d?.respostas.find((x) => x.q === q);
                return <tr key={e.id}><td>{nome(e)}</td><td>{tempo(r("bot")?.min)}{r("bot") ? ` (${r("bot")!.n})` : ""}</td><td>{tempo(r("humano")?.min)}{r("humano") ? ` (${r("humano")!.n})` : ""}</td><td style={{ color: d?.sem_resposta ? "var(--am)" : undefined }}>{d?.sem_resposta ?? 0}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <small>Entre parênteses, quantas respostas entraram na conta.</small>
      </Box>
    </div>
  );
}

export function Fechamento({ p, nome }: { p: Painel; nome: Nome }) {
  const hoje = new Date(p.gerado_em).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const noMes = new Date(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0).getDate();
  const inicioMes = `${hoje.slice(0, 8)}01`;
  const medicao = p.consumo_desde ? new Date(p.consumo_desde).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) : hoje;
  // Divide pelos dias realmente medidos neste mês (a medição pode ter começado no meio dele).
  const medidos = Number(hoje.slice(8)) - Number((medicao > inicioMes ? medicao : inicioMes).slice(8)) + 1;
  return (
    <div className="g">
      <Box w="w12" t="Fechamento previsto do mês">
        <div className="wrap">
          <table>
            <thead><tr><th>Empresa</th><th {...aj("Custo no mês")}>Custo até hoje</th><th {...aj("Fechamento previsto do mês", "Custo diário medido multiplicado pelos dias do mês.")}>Previsto no mês</th><th {...aj("Teto")}>Teto</th><th {...aj("Mensalidade menos custo", "Mensalidade menos o custo previsto: quanto sobraria do mês se o cliente pagar.")}>Sobra da mensalidade</th></tr></thead>
            <tbody>
              {p.empresas.map((e) => {
                const c = somaCusto(e.consumo), prev = (c / Math.max(1, medidos)) * noMes;
                return <tr key={e.id}><td>{nome(e)}</td><td>{brl(c)}</td><td style={{ color: prev > teto(e) ? "var(--cr)" : "var(--tl)" }}>{c ? brl(prev) : "sem medição"}</td><td>{brl(teto(e))}</td><td>{c ? brl(preco(e) - prev) : "—"}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <small>Base: {plural(medidos, "dia medido", "dias medidos")} neste mês. Com menos de 7 dias, trate como indicação, não como previsão. {AJUDA["Resultado"]}</small>
      </Box>
    </div>
  );
}

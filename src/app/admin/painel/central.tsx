"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { linkWhatsapp } from "@/lib/link-whatsapp";
import { definirTipoConta } from "./actions";
import AbaCache from "./aba-cache";
import { AJUDA, GUIAS, aj } from "./ajuda";
import Dica from "./dica";
import Analista from "./analista";
import { Fechamento, Horarios, LeituraDoDia, SaudeDetalhe, Semana, TemposPorEmpresa, type Atendimento } from "./analises";
import type { DadosCache } from "./cache-analise";
import {
  DOLAR, ORIGEM, SINAIS, TETO, acoes, custoReais, diasDesde, limite, msgsEntre, pagando, parteDoRobo, preco, saude, somaCusto, teto,
  type Consumo, type Empresa, type Painel, type Tipo,
} from "./dados";
import { Anel, Barras, Box, Kpis, Linhas, cor } from "./graficos";

const ABAS = [["dir", "Diretoria"], ["uso", "Uso e saúde"], ["emp", "Raio-X da empresa"], ["fin", "Financeiro"], ["cache", "Custo e cache"], ["cres", "Crescimento"]] as const;
type Aba = (typeof ABAS)[number][0];
const TIPOS: Record<Tipo, string> = { cliente: "Cliente", interna: "Interna", teste: "Teste", conferir: "A conferir" };
const PLANOS: Record<string, string> = { essencial: "Essencial", profissional: "Profissional", completo: "Completo" };
const FORMAS: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito", cartao: "Cartão", dinheiro: "Dinheiro" };
const forma = (f: string) => FORMAS[f] ?? f;
const CORES = ["--cyan", "--pink", "--pp", "--am", "--tl", "--cr"];

const brl = (v: number, casas = 0) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }) : "nunca");
const corSaude = (p: number) => (p >= 60 ? "--tl" : p >= 35 ? "--am" : "--cr");
const corAcao = { risco: "--cr", ajuda: "--am", upsell: "--tl" } as const;
const nomeAcao = { risco: "Risco", ajuda: "Ajudar", upsell: "Upsell" } as const;

/** Os últimos `n` dias completos no horário de Brasília, do mais antigo até ontem. */
const ultimosDias = (agora: string, n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.parse(agora) - (n - i) * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));

function Contato({ nome, telefone, email, texto }: { nome: string | null; telefone: string | null; email: string | null; texto?: string }) {
  const ola = texto ?? `Oi${nome ? `, ${nome.split(" ")[0]}` : ""}! Aqui é da ivva. Posso te ajudar a aproveitar melhor o sistema? Que dia fica bom para uma conversa rápida?`;
  const zap = linkWhatsapp(telefone, ola);
  return (
    <div className="botoes">
      {zap && <a className="bt" href={zap} target="_blank" rel="noreferrer">WhatsApp</a>}
      {email && <a className="bt" href={`mailto:${email}?subject=${encodeURIComponent("ivva: vamos marcar uma conversa?")}&body=${encodeURIComponent(ola)}`}>E-mail</a>}
      {!zap && !email && <small>Sem contato cadastrado</small>}
    </div>
  );
}

export default function Central({ p, cache, atendimento }: { p: Painel; cache: DadosCache[]; atendimento: Atendimento[] }) {
  const agora = p.gerado_em;
  const clientes = p.empresas.filter((e) => e.tipo === "cliente");
  const [aba, setAba] = useState<Aba>("dir");
  const [escolhida, setEscolhida] = useState(clientes[0]?.id ?? p.empresas[0]?.id ?? "");
  const emp = p.empresas.find((e) => e.id === escolhida) ?? p.empresas[0];
  const abrir = (id: string) => { setEscolhida(id); setAba("emp"); window.scrollTo(0, 0); };
  const nome = (e: Empresa) => <button type="button" className="link" onClick={() => abrir(e.id)}>{e.nome}</button>;

  return (
    <div className="cc">
      <div className="miolo">
        <Link href="/admin" className="voltar">← Voltar ao admin</Link>
        <header>
          <h1>CENTRAL DE CONTROLE IVVA</h1>
          <nav role="tablist" aria-label="Visões">
            {ABAS.map(([id, t]) => <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} data-ajuda={AJUDA[t]}>{t}</button>)}
          </nav>
        </header>
        <p className="nota">Dados ao vivo, atualiza a cada minuto · {new Date(agora).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · números gerais contam só as contas marcadas como Cliente ({clientes.length})</p>
        <details className="guia">
          <summary>Como ler esta tela</summary>
          <ul>{GUIAS[aba].map((l) => <li key={l}>{l}</li>)}</ul>
          <p>Passe o mouse (ou toque) em qualquer título, número, círculo ou botão marcado com ? para ver a explicação.</p>
        </details>
        <Dica />
        {!emp ? <p className="nota">Nenhuma empresa cadastrada.</p> : (
          <>
            <Analista aba={aba} p={p} clientes={clientes} emp={emp} cache={cache} atendimento={atendimento} />
            {aba === "dir" && <Diretoria p={p} clientes={clientes} nome={nome} />}
            {aba === "uso" && <Uso p={p} clientes={clientes} nome={nome} atendimento={atendimento} />}
            {aba === "emp" && <RaioX p={p} e={emp} trocar={setEscolhida} atendimento={atendimento} />}
            {aba === "fin" && <Financeiro p={p} clientes={clientes} nome={nome} />}
            {aba === "cache" && <AbaCache p={p} dados={cache} clientes={clientes} nome={nome} />}
            {aba === "cres" && <Crescimento p={p} clientes={clientes} nome={nome} agora={agora} />}
          </>
        )}
      </div>
    </div>
  );
}

/** Frase do balão de saúde de um cliente: o que ele já usa e o que falta. */
function explicaSaude(e: Empresa, agora: string) {
  const usa = SINAIS.filter(([, f]) => f(e, agora)).map(([t]) => t), falta = SINAIS.filter(([, f]) => !f(e, agora)).map(([t]) => t);
  return `${e.nome}: cumpre ${usa.length} de ${SINAIS.length} sinais. Usa: ${usa.join(", ") || "nenhum"}. Falta: ${falta.join(", ") || "nada"}.`;
}

type PV = { p: Painel; clientes: Empresa[]; nome: (e: Empresa) => React.ReactNode };

function somaDias(lista: Empresa[], dias: string[], campo: "c" | "r" | "h") {
  return dias.map((d) => lista.reduce((t, e) => t + (e.dias.find((x) => x.d === d)?.[campo] ?? 0), 0));
}

function Movimento({ lista, agora }: { lista: Empresa[]; agora: string }) {
  const dias = ultimosDias(agora, 14);
  return (
    <Linhas
      rotulos={dias.map((d) => d.slice(8))}
      series={[
        { nome: "Mensagens de clientes", c: "--cyan", v: somaDias(lista, dias, "c") },
        { nome: "Respostas do robô", c: "--pink", v: somaDias(lista, dias, "r") },
        { nome: "Respostas da equipe", c: "--pp", v: somaDias(lista, dias, "h") },
      ]}
    />
  );
}

function Diretoria({ p, clientes, nome }: PV) {
  const agora = p.gerado_em;
  const receita = clientes.filter(pagando).reduce((t, e) => t + preco(e), 0);
  const emTeste = clientes.filter((e) => !pagando(e));
  const potencial = emTeste.reduce((t, e) => t + preco(e), 0);
  const custo = somaCusto(p.empresas.flatMap((e) => e.consumo)) + somaCusto(p.consumo_sem_cliente);
  const usando = clientes.filter((e) => e.whatsapp && msgsEntre(e, agora, 0, 6).r > 0).length;
  const dias30 = clientes.flatMap((e) => e.dias);
  const robo = parteDoRobo(dias30);
  const fila = clientes.map((e) => ({ e, a: acoes(e, agora) })).filter((x) => x.a.length).sort((a, b) => b.a[0].peso - a.a[0].peso);
  const semConta = p.leads.filter((l) => !l.tenant_id && !l.admin);
  return (
    <>
      <Kpis itens={[
        ["Receita no mês", brl(receita), `${clientes.filter(pagando).length} pagando`, "--tl"],
        ["Em teste, se assinarem", brl(potencial), `${emTeste.length} cliente(s), preço de tabela`, "--pp"],
        ["Custo de IA no mês", brl(custo, 2), p.consumo_desde ? `medido desde ${data(p.consumo_desde)}` : "medição começando", "--cr"],
        ["Clientes", clientes.length, `${p.empresas.length - clientes.length} conta(s) fora da soma`],
        ["Usando de verdade", `${usando} de ${clientes.length}`, "robô respondeu nos últimos 7 dias", "--am"],
        ["Resposta pelo robô", robo === null ? "—" : `${robo}%`, "30 dias; o resto é a equipe", "--pink"],
      ]} />
      <LeituraDoDia p={p} clientes={clientes} />
      <div className="g">
        <Box w="w5" t="Falar hoje, nesta ordem">
          {fila.length === 0 && semConta.length === 0 && <p className="vazio">Nenhuma pendência.</p>}
          {fila.map(({ e, a }) => (
            <div className="row" key={e.id} style={cor(corAcao[a[0].tipo])}>
              <span>{nome(e)}<small>{a[0].titulo}: {a[0].porque}{a.length > 1 ? ` · +${a.length - 1} ponto(s)` : ""}</small></span>
              <span className="v" {...aj(nomeAcao[a[0].tipo])}>{nomeAcao[a[0].tipo]}</span>
              <Contato nome={e.dono} telefone={e.telefone} email={e.email} />
            </div>
          ))}
          {semConta.map((l) => (
            <div className="row" key={l.email + l.criado_em} style={cor("--am")}>
              <span>{l.nome}<small>Deixou os dados em {data(l.criado_em)} e não criou a conta</small></span>
              <span className="v" {...aj("Lead")}>Lead</span>
              <Contato nome={l.nome} telefone={l.telefone} email={l.email} />
            </div>
          ))}
        </Box>
        <Box w="w7" t="Movimento da operação · 14 dias"><Movimento lista={clientes} agora={agora} /></Box>
      </div>
      <Semana p={p} lista={clientes} nome={nome} />
      <div className="g">
        <Box t="Saúde dos clientes">
          <div className="rings">{clientes.map((e) => <Anel key={e.id} p={saude(e, agora)} c={corSaude(saude(e, agora))} rotulo={e.nome} ajuda={explicaSaude(e, agora)} />)}</div>
        </Box>
        <Box t="Recursos que os clientes adotaram">
          <Barras itens={SINAIS.map(([t, f]) => { const q = clientes.filter((e) => f(e, agora)).length; return { chave: t, rotulo: t, v: q, texto: `${q} de ${clientes.length}` }; })} />
        </Box>
        <Box t="Quem atende · 30 dias">
          <div className="rings">
            <Anel p={robo} c="--pink" rotulo="Robô" ajuda="Parte das respostas dos últimos 30 dias dada pelo robô." />
            <Anel p={robo === null ? null : 100 - robo} c="--pp" rotulo="Equipe" ajuda="Parte das respostas dos últimos 30 dias dada por pessoas da equipe do cliente." />
          </div>
        </Box>
      </div>
    </>
  );
}

function Uso({ p, clientes, nome, atendimento }: PV & { atendimento: Atendimento[] }) {
  const agora = p.gerado_em;
  const soma = (f: (e: Empresa) => number) => clientes.reduce((t, e) => t + f(e), 0);
  const formas = new Map<string, { n: number; v: number }>();
  clientes.forEach((e) => Object.entries(e.vendas).forEach(([f, x]) => { const a = formas.get(f) ?? { n: 0, v: 0 }; formas.set(f, { n: a.n + x.n, v: a.v + Number(x.v) }); }));
  return (
    <>
      <div className="g">
        <Box w="w12" t="Mapa de uso · clique no nome para detalhar">
          <div className="wrap">
            <table>
              <thead><tr><th>Empresa</th><th {...aj("Tipo")}>Tipo</th><th {...aj("Saúde")}>Saúde</th>{SINAIS.map(([t]) => <th key={t} {...aj(t)}>{t}</th>)}<th {...aj("Último acesso")}>Último acesso</th></tr></thead>
              <tbody>
                {p.empresas.map((e) => (
                  <tr key={e.id}>
                    <td>{nome(e)}</td><td>{TIPOS[e.tipo]}</td>
                    <td style={{ color: `var(${corSaude(saude(e, agora))})` }}><b>{saude(e, agora)}%</b></td>
                    {SINAIS.map(([t, f]) => <td key={t}><span className={`dot ${f(e, agora) ? "s" : ""}`} role="img" aria-label={`${t}: ${f(e, agora) ? "usa" : "não usa"}`} data-ajuda={`${e.nome} ${f(e, agora) ? "usa" : "não usa"} · ${t}: ${AJUDA[t]}`} /></td>)}
                    <td>{data(e.ultimo_acesso)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Box>
      </div>
      <Horarios dados={atendimento} lista={clientes} />
      <TemposPorEmpresa dados={atendimento} lista={p.empresas} nome={nome} />
      <div className="g">
        <Box t="Respostas pelo robô · 30 dias">
          <Barras itens={p.empresas.map((e) => ({ e, v: parteDoRobo(e.dias) })).filter((x) => x.v !== null).map(({ e, v }) => ({ chave: e.id, rotulo: nome(e), v: v!, texto: `${v}%`, c: "--pink" }))} />
        </Box>
        <Box t="Recebimento online · clientes">
          <Barras itens={[
            { chave: "asaas", rotulo: "Asaas ligado", v: clientes.filter((e) => e.asaas).length },
            { chave: "mp", rotulo: "Mercado Pago ligado", v: clientes.filter((e) => e.mercadopago).length },
            { chave: "pix", rotulo: "Chave Pix cadastrada", v: clientes.filter((e) => e.pix_chave).length },
            { chave: "cob", rotulo: "Cobranças criadas", v: soma((e) => e.cobrancas) },
            { chave: "pagas", rotulo: "Cobranças pagas", v: soma((e) => e.cobrancas_pagas) },
          ]} />
        </Box>
        <Box t="Vendas lançadas por forma · clientes">
          <Barras itens={[...formas].map(([f, x]) => ({ chave: f, rotulo: forma(f), v: x.n, texto: `${x.n} · ${brl(x.v)}`, c: "--am" }))} />
        </Box>
      </div>
      <Kpis itens={[
        ["Contatos na base", soma((e) => e.contatos), "de todos os clientes"],
        ["Conversas", soma((e) => e.conversas), "desde o início", "--pp"],
        ["Itens de conhecimento", soma((e) => e.base), "o que o robô sabe", "--tl"],
        ["Agendamentos", soma((e) => e.agendamentos), `${soma((e) => e.agendamentos_ia)} feitos pelo robô`, "--am"],
        ["Pessoas com acesso", soma((e) => e.usuarios), `${soma((e) => e.profissionais)} profissionais`],
        ["Tamanho do banco", `${(p.banco_bytes / 1048576).toFixed(1)} MB`, "sistema inteiro", "--pink"],
      ]} />
    </>
  );
}

function RaioX({ p, e, trocar, atendimento }: { p: Painel; e: Empresa; trocar: (id: string) => void; atendimento: Atendimento[] }) {
  const agora = p.gerado_em;
  const [salvando, iniciar] = useTransition();
  const [erro, setErro] = useState(false);
  const custo = somaCusto(e.consumo), t = teto(e), s = saude(e, agora), mes = msgsEntre(e, agora, 0, 29);
  const falta = SINAIS.filter(([, f]) => !f(e, agora));
  const lista = acoes(e, agora);
  const respostas = e.consumo.filter((c) => c.o === "atendimento" || c.o === "simulador").reduce((a, c) => a + c.n, 0);
  const porOrigem = agrupar(e.consumo);
  return (
    <>
      <p className="nota">
        <label>Empresa <select value={e.id} onChange={(ev) => trocar(ev.target.value)}>{p.empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>{" "}
        <label>Tipo <select value={e.tipo} disabled={salvando} onChange={(ev) => { const v = ev.target.value; setErro(false); iniciar(async () => { const r = await definirTipoConta(e.id, v); if (!r.ok) setErro(true); }); }}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {erro && <span role="alert"> Não consegui salvar. Tente de novo.</span>}
        <br />
        Plano {PLANOS[e.plano] ?? e.plano} · {brl(preco(e))}/mês · {pagando(e) ? "pagando" : `em teste${e.teste_fim ? ` até ${data(e.teste_fim)}` : ""}`} · cliente desde {data(e.criado_em)} · último acesso {data(e.ultimo_acesso)}
        {e.dono ? ` · responsável: ${e.dono}` : ""}
      </p>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}><Contato nome={e.dono} telefone={e.telefone} email={e.email} /></div>
      <Kpis itens={[
        ["Pessoas com acesso", e.usuarios, `${e.profissionais} profissional(is)`],
        ["Contatos na base", e.contatos, `${e.conversas} conversas`],
        ["Mensagens recebidas", mes.c, "30 dias"],
        ["Respostas do robô", mes.r, `equipe: ${mes.h} (30 dias)`, "--pink"],
        ["Agendamentos", e.agendamentos, `${e.agendamentos_ia} pelo robô`, "--pp"],
        ["Vendas lançadas", Object.values(e.vendas).reduce((a, x) => a + x.n, 0), Object.entries(e.vendas).map(([f, x]) => `${forma(f)} ${x.n}`).join(" · ") || "nenhuma", "--am"],
      ]} />
      <div className="g">
        <Box t="Indicadores">
          <div className="rings">
            <Anel p={s} c={corSaude(s)} rotulo="Saúde de uso" />
            <Anel p={parteDoRobo(e.dias)} c="--pink" rotulo="Robô atende" ajuda="Parte das respostas dos últimos 30 dias que o robô deu sozinho nesta empresa." />
            <Anel p={Math.round((e.conversas_mes / Math.max(1, limite(e))) * 100)} rotulo="Limite do plano" texto={String(e.conversas_mes)} />
            <Anel p={e.conversas ? Math.round((e.assumido_celular / e.conversas) * 100) : null} c="--am" rotulo="Equipe assumiu" />
          </div>
          <div className="leg">{e.conversas_mes} de {limite(e)} conversas no mês · {e.assumido_celular} conversas assumidas pelo celular · {e.pediu_humano} passadas pelo robô para a equipe</div>
        </Box>
        <Box w="w8" t="Atendimento por dia · 14 dias"><Movimento lista={[e]} agora={agora} /></Box>
      </div>
      <Horarios dados={atendimento} lista={[e]} />
      <div className="g">
        <Box w="w12" t="O que compõe a saúde"><div className="duas"><SaudeDetalhe e={e} agora={agora} /></div></Box>
      </div>
      <div className="g">
        <Box t="Como ajudar este cliente">
          {lista.length === 0 && <p className="vazio">Nenhum ponto pendente.</p>}
          {lista.map((a) => (
            <div className="row" key={a.titulo} style={cor(corAcao[a.tipo])}><span>{a.titulo}<small>{a.porque}</small></span><span className="v" {...aj(nomeAcao[a.tipo])}>{nomeAcao[a.tipo]}</span></div>
          ))}
        </Box>
        <Box t="Configuração do robô">
          <Barras itens={[
            { chave: "base", rotulo: "Itens na base", v: e.base },
            { chave: "regras", rotulo: "Regras do dono", v: e.regras, c: "--pp" },
            { chave: "testes", rotulo: "Testes no simulador", v: e.testes, c: "--pink" },
            { chave: "prod", rotulo: "Produtos e serviços", v: e.produtos, c: "--am" },
            { chave: "midias", rotulo: "Fotos e vídeos", v: e.midias },
            { chave: "camp", rotulo: "Campanhas", v: e.campanhas, c: "--pp" },
          ]} />
        </Box>
        <Box t="Conexões e recursos">
          {[["WhatsApp", e.whatsapp], ["Google Agenda", e.google], ["Asaas", e.asaas], ["Mercado Pago", e.mercadopago], ["Chave Pix", e.pix_chave], ["Horários por dia", e.horarios]].map(([n, ok]) => (
            <div className="row" key={String(n)} style={cor(ok ? "--tl" : "--cr")} {...aj(String(n), n === "Google Agenda" ? "A agenda do Google do cliente está ligada." : n === "Asaas" || n === "Mercado Pago" ? "Conta para receber pagamentos online." : n === "Chave Pix" ? "Chave Pix cadastrada para o robô informar." : n === "Horários por dia" ? AJUDA["Horários"] : AJUDA[String(n)])}><span>{n}</span><span className="v">{ok ? "ligado" : "não"}</span></div>
          ))}
          <small>Sem uso: {falta.map(([n]) => n).join(", ") || "nada"}</small>
        </Box>
      </div>
      <Kpis itens={[
        ["Custo de IA no mês", brl(custo, 2), p.consumo_desde ? `desde ${data(p.consumo_desde)}` : "medição começando", custo > t ? "--cr" : "--cyan"],
        ["Teto do plano (25%)", brl(t), "limite programado", "--pp"],
        ["Mensalidade menos custo", brl(preco(e) - custo, 2), pagando(e) ? "sobra no mês" : "se estivesse pagando", "--tl"],
        ["Custo por resposta", respostas ? brl(somaCusto(e.consumo.filter((c) => c.o === "atendimento" || c.o === "simulador")) / respostas, 2) : "—", `${respostas} chamadas do robô`, "--am"],
      ]} />
      <div className="g">
        <Box w="w8" t="Custo acumulado no mês contra o teto"><CustoLinhas p={p} lista={[e]} base={p.empresas.filter((x) => x.tipo === "cliente")} tetoMes={t} /></Box>
        <Box t="De onde vem o custo">
          <Barras itens={porOrigem.map(([o, v], i) => ({ chave: o, rotulo: ORIGEM[o] ?? o, v, texto: brl(v, 2), c: CORES[i % CORES.length] }))} />
        </Box>
      </div>
    </>
  );
}

function agrupar(l: Consumo[]): [string, number][] {
  const m = new Map<string, number>();
  l.forEach((c) => m.set(c.o, (m.get(c.o) ?? 0) + custoReais(c)));
  return [...m].sort((a, b) => b[1] - a[1]);
}

/** Linha do cliente (ou total), média dos clientes e teto proporcional ao dia do mês. */
function CustoLinhas({ p, lista, base, tetoMes }: { p: Painel; lista: Empresa[]; base: Empresa[]; tetoMes: number }) {
  const hoje = new Date(p.gerado_em).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const mes = hoje.slice(0, 8), n = Number(hoje.slice(8));
  const noMes = new Date(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0).getDate();
  const dias = Array.from({ length: n }, (_, i) => `${mes}${String(i + 1).padStart(2, "0")}`);
  const acumulado = (l: Empresa[], divisor: number) => {
    let t = 0;
    return dias.map((d) => { t += somaCusto(l.flatMap((e) => e.consumo.filter((c) => c.d === d))) / divisor; return t; });
  };
  return (
    <Linhas
      rotulos={dias.map((d) => d.slice(8))}
      series={[
        { nome: lista.length === 1 ? lista[0].nome : "Todos os clientes", c: "--cyan", v: acumulado(lista, 1) },
        ...(base.length ? [{ nome: "Média por cliente", c: "--tl", v: acumulado(base, base.length) }] : []),
        { nome: "Teto programado (R$)", c: "--cr", tracejada: true, v: dias.map((_, i) => (tetoMes * (i + 1)) / noMes) },
      ]}
    />
  );
}

function Financeiro({ p, clientes, nome }: PV) {
  const [filtro, setFiltro] = useState("");
  const escolhida = p.empresas.find((e) => e.id === filtro);
  const receita = clientes.filter(pagando).reduce((t, e) => t + preco(e), 0);
  const todos = [...p.empresas.flatMap((e) => e.consumo), ...p.consumo_sem_cliente];
  const custo = somaCusto(todos);
  const acima = clientes.filter((e) => somaCusto(e.consumo) > teto(e)).length;
  return (
    <>
      <Kpis itens={[
        ["Receita no mês", brl(receita), "assinaturas ativas", "--tl"],
        ["Custo de IA no mês", brl(custo, 2), "inclui testes e contas internas", "--cr"],
        ["Resultado", brl(receita - custo, 2), "receita menos IA", receita >= custo ? "--tl" : "--cr"],
        ["Clientes acima do teto", acima, `teto = ${TETO * 100}% da mensalidade`, "--am"],
        ["Teto somado", brl(clientes.reduce((t, e) => t + teto(e), 0)), `${clientes.length} cliente(s)`, "--pp"],
      ]} />
      <p className="nota">
        <label>Filtrar gráfico <select value={filtro} onChange={(e) => setFiltro(e.target.value)}><option value="">Todos os clientes</option>{p.empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <br />Custo estimado pelos tokens medidos, com dólar a {brl(DOLAR, 2)}. {p.consumo_desde ? `A medição começou em ${data(p.consumo_desde)}: o que veio antes não aparece.` : "A medição acabou de começar: os valores aparecem conforme o robô responder."}
      </p>
      <div className="g">
        <Box w="w8" t="Custo acumulado, média e teto">
          <CustoLinhas p={p} lista={escolhida ? [escolhida] : clientes} base={clientes} tetoMes={escolhida ? teto(escolhida) : clientes.reduce((t, e) => t + teto(e), 0)} />
        </Box>
        <Box t="De onde vem o custo">
          <Barras itens={agrupar(escolhida ? escolhida.consumo : todos).map(([o, v], i) => ({ chave: o, rotulo: ORIGEM[o] ?? o, v, texto: brl(v, 2), c: CORES[i % CORES.length] }))} />
        </Box>
      </div>
      <Fechamento p={p} nome={nome} />
      <div className="g">
        <Box w="w12" t="Ganho e perda por empresa">
          <div className="wrap">
            <table>
              <thead><tr>{["Empresa", "Tipo", "Plano", "Mensalidade", "Pagando", "Custo no mês", "Teto", "Resultado hoje"].map((t) => <th key={t} {...aj(t)}>{t}</th>)}<th {...aj("Limite do plano")}>Conversas</th></tr></thead>
              <tbody>
                {p.empresas.map((e) => {
                  const c = somaCusto(e.consumo), r = (pagando(e) ? preco(e) : 0) - c;
                  return (
                    <tr key={e.id}>
                      <td>{nome(e)}</td><td>{TIPOS[e.tipo]}</td><td>{PLANOS[e.plano] ?? e.plano}</td><td>{brl(preco(e))}</td><td>{pagando(e) ? "sim" : "não"}</td>
                      <td style={{ color: c > teto(e) ? "var(--cr)" : undefined }}>{brl(c, 2)}</td><td>{brl(teto(e))}</td>
                      <td style={{ color: r < 0 ? "var(--cr)" : "var(--tl)" }}>{brl(r, 2)}</td><td>{e.conversas_mes} de {limite(e)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {p.consumo_sem_cliente.length > 0 && <small>Demonstração pública do site: {brl(somaCusto(p.consumo_sem_cliente), 2)} no mês.</small>}
        </Box>
      </div>
    </>
  );
}

function Crescimento({ p, clientes, nome, agora }: PV & { agora: string }) {
  const leads = p.leads.filter((l) => !l.admin && p.empresas.find((e) => e.id === l.tenant_id)?.tipo !== "teste" && p.empresas.find((e) => e.id === l.tenant_id)?.tipo !== "interna");
  const entrou = leads.filter((l) => l.tenant_id);
  const comZap = entrou.filter((l) => p.empresas.find((e) => e.id === l.tenant_id)?.whatsapp);
  const pagou = entrou.filter((l) => { const e = p.empresas.find((x) => x.id === l.tenant_id); return e && pagando(e); });
  const upsell = clientes.flatMap((e) => acoes(e, agora).filter((a) => a.tipo === "upsell").map((a) => ({ e, a })));
  const testes = clientes.filter((e) => e.teste_fim && !pagando(e)).sort((a, b) => a.teste_fim!.localeCompare(b.teste_fim!));
  return (
    <>
      <div className="g">
        <Box w="w6" t="Funil das listas de interesse">
          <Barras itens={([["Deixaram os dados", leads.length], ["Criaram a conta", entrou.length], ["Conectaram o WhatsApp", comZap.length], ["Estão pagando", pagou.length]] as const).map(([rotulo, v], i, l) => ({
            chave: rotulo, rotulo, v, texto: i && l[i - 1][1] ? `${v} · ${Math.round((v / l[i - 1][1]) * 100)}% do passo anterior` : String(v),
          }))} />
          <small>Visitas e cliques no site ainda não são contados aqui.</small>
        </Box>
        <Box w="w6" t="Fim dos testes">
          {testes.length === 0 && <p className="vazio">Nenhum teste com data de término.</p>}
          {testes.map((e) => (
            <div className="row" key={e.id} style={cor("--am")}><span>{nome(e)}<small>termina em {data(e.teste_fim)}</small></span><span className="v">{Math.max(0, -(diasDesde(e.teste_fim, agora) ?? 0))} dias</span></div>
          ))}
        </Box>
      </div>
      <div className="g">
        <Box w="w6" t="Pessoas das listas">
          {leads.length === 0 && <p className="vazio">Ninguém na lista ainda.</p>}
          {leads.map((l) => {
            const e = p.empresas.find((x) => x.id === l.tenant_id);
            const parou = !e ? "não criou a conta" : !e.whatsapp ? "entrou, sem WhatsApp" : !pagando(e) ? "usando, em teste" : "pagando";
            return (
              <div className="row" key={l.email + l.campanha} style={cor(!e ? "--cr" : !e.whatsapp ? "--am" : "--tl")}>
                <span>{e ? nome(e) : l.nome}<small>{l.nome} · {data(l.criado_em)} · {l.campanha}{l.convite_em ? ` · convite ${data(l.convite_em)}` : ""}</small></span>
                <span className="v">{parou}</span>
                <Contato nome={l.nome} telefone={l.telefone} email={l.email} />
              </div>
            );
          })}
        </Box>
        <Box w="w6" t="Começaram o cadastro e pararam">
          {p.cadastros_parados.length === 0 && <p className="vazio">Ninguém parado no meio.</p>}
          {p.cadastros_parados.map((l) => (
            <div className="row" key={l.email + l.updated_at} style={cor("--am")}>
              <span>{l.nome || l.email}<small>{l.nome_negocio ?? "sem nome do negócio"} · {data(l.updated_at)}</small></span>
              <span className="v">{l.status === "pagamento_aberto" ? "no pagamento" : "no começo"}</span>
              <Contato nome={l.nome} telefone={l.telefone} email={l.email} />
            </div>
          ))}
        </Box>
      </div>
      <div className="g">
        <Box w="w12" t="Oportunidades de plano maior">
          {upsell.length === 0 && <p className="vazio">Nenhum cliente no gatilho hoje (80% do limite de conversas, ou 2 ou mais profissionais no Essencial).</p>}
          {upsell.map(({ e, a }) => (
            <div className="row" key={e.id + a.titulo}><span>{nome(e)}<small>{a.porque}</small></span><span className="v">{a.titulo}</span><Contato nome={e.dono} telefone={e.telefone} email={e.email} /></div>
          ))}
        </Box>
      </div>
    </>
  );
}

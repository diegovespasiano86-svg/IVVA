"use client";

import { useState, useTransition, type ReactNode } from "react";
import { definirModoCache } from "./actions";
import { AJUDA, aj } from "./ajuda";
import { analisar, semCache, CORTE, type Analise, type DadosCache } from "./cache-analise";
import { custoReais, teto, type Empresa, type Painel } from "./dados";
import { Anel, Barras, Box, Kpis, Linhas, cor } from "./graficos";

const brl = (v: number, casas = 2) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const MODOS = [["desligado", "Desligado"], ["simulador", "Só simulador"], ["ligado", "Ligado"]] as const;

/** Três posições. "Ligado" mexe no atendimento real, por isso pede confirmação. */
function Chave({ a }: { a: Analise }) {
  const [salvando, iniciar] = useTransition();
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState(false);
  const salvar = (modo: string) => {
    setConfirmar(false);
    setErro(false);
    iniciar(async () => { const r = await definirModoCache(a.e.id, modo); if (!r.ok) setErro(true); });
  };
  return (
    <div className="chave" role="group" aria-label={`Cache de ${a.e.nome}`}>
      {MODOS.map(([id, t]) => (
        <button key={id} type="button" data-ajuda={AJUDA[t]} disabled={salvando} aria-pressed={a.modo === id} onClick={() => (a.modo === id ? null : id === "ligado" ? setConfirmar(true) : salvar(id))}>{t}</button>
      ))}
      {confirmar && (
        <span className="aviso" role="alert">Vale para o atendimento real no WhatsApp.
          <button type="button" onClick={() => salvar("ligado")}>Confirmar</button>
          <button type="button" onClick={() => setConfirmar(false)}>Cancelar</button>
        </span>
      )}
      {salvando && <span className="aviso">Salvando…</span>}
      {erro && <span className="aviso" role="alert">Não consegui salvar. Tente de novo.</span>}
    </div>
  );
}

export default function AbaCache({ p, dados, clientes, nome }: { p: Painel; dados: DadosCache[]; clientes: Empresa[]; nome: (e: Empresa) => ReactNode }) {
  const linhas = dados.flatMap((d) => d.consumo);
  const chamadas = linhas.reduce((t, l) => t + l.n, 0);
  const media = chamadas ? linhas.reduce((t, l) => t + semCache(l), 0) / chamadas : 0.17;
  const todas = p.empresas.map((e) => analisar(e, dados.find((d) => d.id === e.id), media)).sort((a, b) => b.projecao - a.projecao || b.respostas - a.respostas);
  const reais = todas.filter((a) => clientes.some((c) => c.id === a.e.id));
  const total = (f: (a: Analise) => number) => reais.reduce((t, a) => t + f(a), 0);
  const medidas = linhas.filter((l) => l.cc);
  const poupado = medidas.reduce((t, l) => t + semCache(l) - custoReais(l), 0);
  const hoje = new Date(p.gerado_em).getTime();
  const dias = Array.from({ length: 14 }, (_, i) => new Date(hoje - (13 - i) * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  const porDia = (f: typeof custoReais) => dias.map((d) => linhas.filter((l) => l.d === d).reduce((t, l) => t + f(l), 0));
  const comDados = todas.filter((a) => a.ritmo !== null);

  return (
    <>
      <Kpis itens={[
        ["Projeção por mês", brl(total((a) => a.projecao), 0), "clientes, sem cache", "--cr"],
        ["Com cache", brl(total((a) => a.projecaoComCache), 0), "clientes, se ligado em todos", "--cyan"],
        ["Economia possível", brl(total((a) => a.projecao - a.projecaoComCache), 0), "por mês (estimativa)", "--tl"],
        ["Economia já medida", brl(poupado), medidas.length ? "nas chamadas com cache, 30 dias" : "nenhuma chamada com cache ainda", "--pp"],
        ["Cache ligado", `${todas.filter((a) => a.modo === "ligado").length}`, `${todas.filter((a) => a.modo === "simulador").length} em teste no simulador`, "--am"],
        ["Acima do teto", reais.filter((a) => a.projecaoComCache > teto(a.e)).length, "clientes, mesmo com cache", "--pink"],
      ]} />
      <div className="g">
        <Box w="w12" t="Escolha por cliente">
          {todas.map((a) => (
            <div className="row" key={a.e.id} style={cor(a.rec.cor)}>
              <span>{nome(a.e)}<small>{a.rec.porque}</small>{a.alertas.map((t) => <small key={t} style={{ color: "var(--am)" }}>Atenção: {t}</small>)}</span>
              <span className="v">{a.rec.acao}</span>
              <Chave a={a} />
            </div>
          ))}
          <small>Desligado: o robô funciona como sempre. Só simulador: o cache vale apenas nos testes. Ligado: vale também no WhatsApp.</small>
        </Box>
      </div>
      <div className="g">
        <Box w="w12" t="Acompanhamento por cliente">
          <div className="wrap">
            <table>
              <thead><tr>{["Empresa", "Respostas 30 dias", "Por dia de uso", "Até 5 min", "Confiança", "Custo medido", "Por resposta", "Mês sem cache", "Mês com cache", "Teto", "Economia prevista", "Economia medida"].map((t) => <th key={t} {...aj(t)}>{t}</th>)}</tr></thead>
              <tbody>
                {todas.map((a) => (
                  <tr key={a.e.id}>
                    <td>{nome(a.e)}</td><td>{a.respostas}</td><td>{a.porDia ? a.porDia.toFixed(1).replace(".", ",") : "—"}</td><td>{pct(a.ritmo)}</td><td>{a.confianca}</td>
                    <td>{brl(a.custo)}</td><td>{a.respostas || a.chamadas ? `${brl(a.porResposta)}${a.estimadoPelaMedia ? " *" : ""}` : "—"}</td>
                    <td style={{ color: a.projecao > teto(a.e) ? "var(--cr)" : undefined }}>{brl(a.projecao, 0)}</td>
                    <td style={{ color: a.projecaoComCache > teto(a.e) ? "var(--cr)" : "var(--tl)" }}>{brl(a.projecaoComCache, 0)}</td>
                    <td>{brl(teto(a.e), 0)}</td><td>{pct(a.economiaPrevista)}</td><td>{a.economiaReal === null ? "—" : `${pct(a.economiaReal)} (${a.chamadasComCache})`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>* estimado pela média das outras empresas, por ainda não ter medição própria. A projeção repete o ritmo dos dias de uso; é estimativa, não fatura.</small>
        </Box>
      </div>
      <div className="g">
        <Box w="w8" t="Custo por dia · com e sem cache (14 dias)">
          <Linhas rotulos={dias.map((d) => d.slice(8))} series={[{ nome: "Custo real (R$)", c: "--cyan", v: porDia(custoReais) }, { nome: "Se não houvesse cache (R$)", c: "--cr", v: porDia(semCache), tracejada: true }]} />
        </Box>
        <Box t={`Ritmo: chamadas em até 5 minutos (compensa acima de ${Math.round(CORTE * 100)}%)`}>
          <div className="rings">
            {comDados.map((a) => <Anel key={a.e.id} p={Math.round(a.ritmo! * 100)} c={a.ritmo! > CORTE ? "--tl" : "--cr"} rotulo={a.e.nome} ajuda={`${a.e.nome}: ${Math.round(a.ritmo! * 100)}% das chamadas vêm até 5 minutos depois da anterior. Confiança ${a.confianca.toLowerCase()}.`} />)}
          </div>
          {!comDados.length && <p className="vazio">Ainda sem dados.</p>}
        </Box>
      </div>
      <div className="g">
        <Box w="w6" t="Projeção do mês sem cache">
          <Barras itens={comDados.map((a) => ({ chave: a.e.id, rotulo: nome(a.e), v: a.projecao, texto: brl(a.projecao, 0), c: "--cr" }))} />
        </Box>
        <Box w="w6" t="Quanto o cache pode economizar por mês">
          <Barras itens={comDados.map((a) => ({ chave: a.e.id, rotulo: nome(a.e), v: Math.max(0, a.projecao - a.projecaoComCache), texto: brl(a.projecao - a.projecaoComCache, 0), c: "--tl" }))} />
        </Box>
      </div>
    </>
  );
}

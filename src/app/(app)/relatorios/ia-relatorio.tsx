"use client";

import { useState, useTransition } from "react";
import { Bell, BellOff, Download, Pin, PinOff, Sparkles, Trash2, Pencil, Wand2 } from "lucide-react";
import RelatorioVisual from "@/components/relatorio-visual";
import { descreverFiltros, GRAFICOS, type Grafico, type Resultado, type Spec } from "@/lib/relatorio-spec";
import {
  agendarRelatorio,
  apagarRelatorio,
  explicarResultado,
  fixarRelatorio,
  gerarRelatorio,
  renomearRelatorio,
  restaurarRelatorio,
  rodarRelatorio,
  salvarRelatorio,
} from "./ia-actions";

export type Salvo = { id: string; titulo: string; spec: Spec; painel: boolean; envio: "diario" | "semanal" | "mensal" | null };

const SUGESTOES = [
  "Vendas por forma de pagamento",
  "Clientes novos por origem",
  "Agendamentos por serviço",
  "Conversas que precisaram de atendente",
  "Clientes sem e-mail",
  "Vendas por profissional",
];
const ROTULO_GRAFICO: Record<Grafico, string> = { barras: "Barras", linha: "Linha", pizza: "Pizza", tabela: "Tabela" };
const ROTULO_ENVIO = { diario: "todo dia", semanal: "toda semana", mensal: "todo mês" } as const;

function baixarCsv(titulo: string, colunas: string[], linhas: (string | number | null)[][]) {
  const seguro = (v: string | number | null) => {
    const t = v === null || v === undefined ? "" : String(v);
    const t2 = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
    return /[";\n\r]/.test(t2) ? `"${t2.replace(/"/g, '""')}"` : t2;
  };
  const corpo = [colunas, ...linhas].map((l) => l.map(seguro).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + corpo + "\r\n"], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ivva-${titulo.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "relatorio"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function IaRelatorio({ salvos, planoLiberado = true }: { salvos: Salvo[]; planoLiberado?: boolean }) {
  const [pedido, setPedido] = useState("");
  const [spec, setSpec] = useState<Spec | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [grafico, setGrafico] = useState<Grafico>("barras");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [leitura, setLeitura] = useState("");
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [novoNome, setNovoNome] = useState("");
  const [agendando, setAgendando] = useState(false);
  const [pendente, iniciar] = useTransition();
  const [apagado, setApagado] = useState<Salvo | null>(null);

  const aviso = (tipo: "ok" | "erro", texto: string) => setMsg({ tipo, texto });

  function mostrar(r: { spec?: Spec; resultado?: Resultado; erro?: string }) {
    if (!r.spec || !r.resultado) return aviso("erro", r.erro ?? "Não consegui montar o relatório.");
    setSpec(r.spec);
    setResultado(r.resultado);
    setGrafico(r.spec.grafico);
    setLeitura("");
    setMsg(null);
    setAgendando(false);
  }

  function gerar(texto: string) {
    const t = texto.trim();
    if (!t) return aviso("erro", "Escreva o que você quer ver.");
    setPedido(t);
    iniciar(async () => mostrar(await gerarRelatorio(t)));
  }

  const salvoAtual = spec ? salvos.find((s) => s.titulo === spec.titulo && JSON.stringify(s.spec) === JSON.stringify(spec)) : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="card p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            gerar(pedido);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <input
            value={pedido}
            onChange={(e) => setPedido(e.target.value)}
            maxLength={300}
            aria-label="O que você quer ver"
            placeholder="Escreva o que você quer ver. Ex.: quais clientes compraram mais de R$ 500?"
            className="min-w-0 flex-1 rounded-[10px] border border-border bg-surface px-3.5 py-2.5 text-[14px]"
            disabled={!planoLiberado}
          />
          <button type="submit" disabled={pendente || !planoLiberado} className="btn btn-primary btn-md shrink-0">
            <Sparkles size={15} /> {pendente ? "Montando…" : "Gerar"}
          </button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGESTOES.map((s) => (
            <button key={s} type="button" disabled={pendente} onClick={() => gerar(s)} className="rounded-full border border-border bg-surface-soft px-3 py-1 text-[12.5px] font-semibold text-ink-soft hover:border-purple hover:text-ink">
              {s}
            </button>
          ))}
        </div>
        <p className="mt-3 text-[12px] text-ink-faint">A Ivva monta o recorte e os números saem dos seus dados. Cada pedido usa uma pequena parte das conversas do seu plano.</p>
      </div>

      {msg && (
        <p role="status" className={`rounded-xl px-4 py-2.5 text-[13px] font-semibold ${msg.tipo === "ok" ? "bg-[#e7f6ee] text-[#176b45]" : "bg-[#fdece9] text-coral"}`}>
          {msg.texto}
        </p>
      )}

      {spec && resultado && (
        <div className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[16px] font-extrabold">{spec.titulo}</h3>
              <p className="mt-0.5 text-[12px] text-ink-faint">
                {resultado.total} {resultado.total === 1 ? "registro" : "registros"} · {descreverFiltros(spec)}
              </p>
            </div>
            {resultado.grupos && (
              <div className="segmented" role="group" aria-label="Tipo de gráfico">
                {GRAFICOS.map((g) => (
                  <button key={g} type="button" aria-current={grafico === g ? "page" : undefined} aria-pressed={grafico === g} onClick={() => setGrafico(g)}>
                    {ROTULO_GRAFICO[g]}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4">
            <RelatorioVisual spec={spec} resultado={resultado} grafico={grafico} />
            {resultado.truncado && <p className="mt-2 text-[12px] text-ink-faint">Mostrando só o começo. Baixe a planilha para ver tudo do recorte.</p>}
          </div>

          <div className="mt-4 flex flex-wrap gap-2 print:hidden">
            {!salvoAtual ? (
              <button
                type="button"
                disabled={pendente}
                className="btn btn-primary btn-sm"
                onClick={() =>
                  iniciar(async () => {
                    const r = await salvarRelatorio(spec);
                    aviso(r.ok ? "ok" : "erro", r.ok ? "Salvo em Meus painéis. Agora você pode fixar no Início ou receber por e-mail." : (r.erro ?? "Não consegui salvar."));
                  })
                }
              >
                Salvar em Meus painéis
              </button>
            ) : (
              <span className="badge badge-brand self-center">Salvo</span>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => baixarCsv(spec.titulo, resultado.colunas, resultado.linhas)}>
              <Download size={14} /> Planilha (CSV)
            </button>
            {salvoAtual && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAgendando((v) => !v)}>
                <Bell size={14} /> Receber por e-mail
              </button>
            )}
            <button
              type="button"
              disabled={pendente}
              className="btn btn-secondary btn-sm"
              onClick={() =>
                iniciar(async () => {
                  const r = await explicarResultado(spec);
                  if (r.texto) setLeitura(r.texto);
                  else aviso("erro", r.erro ?? "Não consegui explicar agora.");
                })
              }
            >
              <Wand2 size={14} /> Explicar o resultado
            </button>
          </div>

          {agendando && salvoAtual && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-surface-soft p-3 text-[13px]">
              <span className="font-semibold">Enviar para o e-mail da sua conta:</span>
              {(["diario", "semanal", "mensal"] as const).map((e) => (
                <button
                  key={e}
                  type="button"
                  disabled={pendente}
                  className={`btn btn-sm ${salvoAtual.envio === e ? "btn-primary" : "btn-secondary"}`}
                  onClick={() =>
                    iniciar(async () => {
                      const r = await agendarRelatorio(salvoAtual.id, e);
                      aviso(r.ok ? "ok" : "erro", r.ok ? `Pronto: você receberá ${ROTULO_ENVIO[e]}, no começo da manhã.` : (r.erro ?? "Não consegui agendar."));
                    })
                  }
                >
                  {ROTULO_ENVIO[e][0].toUpperCase() + ROTULO_ENVIO[e].slice(1)}
                </button>
              ))}
            </div>
          )}

          {leitura && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-surface-soft px-4 py-3 text-[13px] leading-relaxed">{leitura}</p>}
        </div>
      )}

      {apagado && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-soft px-4 py-2.5 text-[13px] font-semibold">
          <span>Painel “{apagado.titulo}” apagado.</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              iniciar(async () => {
                const r = await restaurarRelatorio({ titulo: apagado.titulo, spec: apagado.spec, painel: apagado.painel, envio: apagado.envio });
                if (r.ok) setApagado(null);
                else aviso("erro", r.erro ?? "Não consegui desfazer.");
              })
            }
          >
            Desfazer
          </button>
        </p>
      )}

      <section aria-label="Meus painéis">
        <h3 className="mb-2 text-[15px] font-extrabold">Meus painéis</h3>
        <div className="card overflow-hidden">
          {salvos.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-ink-soft">Gere um relatório e salve para montar o seu painel. Você pode fixar até 5 no Início.</p>
          ) : (
            salvos.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3 first:border-t-0">
                <div className="min-w-0 flex-1">
                  {renomeando === s.id ? (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        iniciar(async () => {
                          const r = await renomearRelatorio(s.id, novoNome);
                          if (r.ok) setRenomeando(null);
                          else aviso("erro", r.erro ?? "Não consegui renomear.");
                        });
                      }}
                    >
                      <input autoFocus value={novoNome} onChange={(e) => setNovoNome(e.target.value)} maxLength={80} aria-label="Novo nome" className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[13px]" />
                      <button type="submit" className="btn btn-primary btn-sm">Salvar</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenomeando(null)}>Cancelar</button>
                    </form>
                  ) : (
                    <>
                      <p className="truncate text-[13.5px] font-bold">{s.titulo}</p>
                      <p className="text-[12px] text-ink-faint">
                        {s.envio ? `Enviado por e-mail ${ROTULO_ENVIO[s.envio]}` : "Envio: quando eu pedir"}
                        {s.painel ? " · fixado no Início" : ""}
                      </p>
                    </>
                  )}
                </div>
                {renomeando !== s.id && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" className="btn btn-secondary btn-sm" disabled={pendente} onClick={() => iniciar(async () => mostrar(await rodarRelatorio(s.spec)))}>
                      Abrir
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={pendente}
                      title={s.painel ? "Tirar do Início" : "Fixar no Início"}
                      aria-label={s.painel ? "Tirar do Início" : "Fixar no Início"}
                      onClick={() =>
                        iniciar(async () => {
                          const r = await fixarRelatorio(s.id, !s.painel);
                          if (!r.ok) aviso("erro", r.erro ?? "Não consegui atualizar.");
                        })
                      }
                    >
                      {s.painel ? <PinOff size={15} /> : <Pin size={15} />}
                    </button>
                    {s.envio && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        title="Parar de receber por e-mail"
                        aria-label="Parar de receber por e-mail"
                        disabled={pendente}
                        onClick={() => iniciar(async () => void (await agendarRelatorio(s.id, null)))}
                      >
                        <BellOff size={15} />
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" title="Renomear" aria-label="Renomear" onClick={() => { setRenomeando(s.id); setNovoNome(s.titulo); }}>
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-coral"
                      title="Apagar"
                      aria-label="Apagar"
                      disabled={pendente}
                      onClick={() =>
                        iniciar(async () => {
                          const r = await apagarRelatorio(s.id);
                          if (!r.ok) return aviso("erro", r.erro ?? "Não consegui apagar.");
                          setApagado(s);
                          window.setTimeout(() => setApagado((a) => (a?.id === s.id ? null : a)), 8000);
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

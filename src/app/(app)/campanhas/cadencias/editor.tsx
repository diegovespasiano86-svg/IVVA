"use client";

import { useState, useTransition } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import CopiarBotao from "@/components/copiar-botao";
import { Conversa } from "@/components/janela";
import { AVISO_IA } from "@/lib/aviso-ia";
import { apagarCadencia, gerarVariacoes, inscreverCliente, salvarCadencia, type Passo } from "./actions";

const ICONES = ["👋", "🔎", "🎁", "📞", "✅"];
const quando = (dia: number) => (dia === 0 ? "No mesmo dia" : `${dia} dia${dia === 1 ? "" : "s"} depois`);

export default function EditorCadencia({ id, nomeInicial, passosIniciais, contatos, negocio }: {
  id: string | null;
  nomeInicial: string;
  passosIniciais: Passo[];
  contatos: { id: string; nome: string }[];
  negocio: string;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [passos, setPassos] = useState<Passo[]>(passosIniciais);
  const [sim, setSim] = useState(0);
  const [respondeu, setRespondeu] = useState(false);
  const [cliente, setCliente] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [variacoes, setVariacoes] = useState<{ passo: number; lista: string[] } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const mudou = JSON.stringify({ nome, passos }) !== JSON.stringify({ nome: nomeInicial, passos: passosIniciais });

  const muda = (i: number, p: Partial<Passo>) => setPassos((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const falas = [
    ...passos.slice(0, sim).map((p) => ({ quem: `${negocio} · ${quando(p.dia).toLowerCase()}`, texto: p.texto.replaceAll("{nome}", "Marcos"), nossa: true })),
    ...(respondeu ? [{ quem: "Marcos (exemplo)", texto: "Oi! Pode mandar sim." }] : []),
  ];

  return (
    <div className="grid gap-3.5 lg:grid-cols-2">
      <section className="card px-5 py-4">
        <input className="input w-full font-bold" aria-label="Nome da cadência" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />
        <p className="mt-1 text-[12px] text-ink-faint">Use {"{nome}"} para o nome do cliente.</p>
        <ol className="mt-3 flex flex-col gap-2.5">
          {passos.map((p, i) => (
            <li key={i} className={`flex gap-3 rounded-xl border px-3 py-3 ${i < sim ? "border-teal/50 bg-teal/5" : "border-border"}`}>
              <span aria-hidden className="text-[20px]">{ICONES[i % ICONES.length]}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-ink-soft">
                  Passo {i + 1} · após
                  <input type="number" min={0} max={365} className="input w-[76px]" aria-label={`Dias do passo ${i + 1}`} value={p.dia} onChange={(e) => muda(i, { dia: Number(e.target.value) })} />
                  dias
                </div>
                <textarea className="input mt-2 min-h-[64px] w-full" aria-label={`Mensagem do passo ${i + 1}`} maxLength={400} value={p.texto} onChange={(e) => muda(i, { texto: e.target.value })} />
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={ocupado || !p.texto.trim()}
                    onClick={() =>
                      iniciar(async () => {
                        setAviso(null);
                        const r = await gerarVariacoes(p.texto);
                        if (r.texto) setVariacoes({ passo: i, lista: r.texto.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 3) });
                        else setAviso({ ok: false, texto: r.erro ?? "" });
                      })
                    }
                  >
                    <Sparkles size={13} /> Gerar variações
                  </button>
                  <CopiarBotao texto={p.texto} rotulo="Copiar" />
                  <button type="button" className="btn btn-ghost btn-sm" aria-label={`Apagar passo ${i + 1}`} onClick={() => setPassos((l) => l.filter((_, k) => k !== i))}><Trash2 size={13} /></button>
                </div>
                <p className="mt-1 text-[11.5px] text-ink-faint">{AVISO_IA}</p>
                {variacoes?.passo === i && (
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {variacoes.lista.map((v) => (
                      <li key={v}>
                        <button type="button" className="w-full rounded-lg bg-surface-soft px-3 py-2 text-left text-[12.5px] hover:bg-purple/10" onClick={() => { muda(i, { texto: v }); setVariacoes(null); }}>{v} <b className="text-purple">usar</b></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap justify-between gap-2">
          <button type="button" className="btn btn-secondary btn-sm" disabled={passos.length >= 10} onClick={() => setPassos((l) => [...l, { dia: (l.at(-1)?.dia ?? 0) + 3, texto: "" }])}><Plus size={13} /> Passo</button>
          <div className="flex gap-2">
            {id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm("Apagar esta cadência? As tarefas já criadas continuam no CRM.")) iniciar(() => apagarCadencia(id)); }}>Apagar cadência</button>}
            <button
              type="button"
              className={`btn btn-primary btn-sm ${ocupado ? "btn-loading" : ""}`}
              disabled={ocupado || (!!id && !mudou)}
              onClick={() =>
                iniciar(async () => {
                  const r = await salvarCadencia(id, nome, passos);
                  setAviso(r.erro ? { ok: false, texto: r.erro } : { ok: true, texto: "Cadência salva." });
                })
              }
            >
              {id ? (mudou ? "Salvar mudanças" : "Salva") : "Salvar cadência"}
            </button>
          </div>
        </div>

        {id && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-2 text-[13px] font-bold">Colocar um cliente nesta cadência</p>
            <div className="flex flex-wrap gap-2">
              <select className="select min-w-0 flex-1" aria-label="Cliente" value={cliente} onChange={(e) => setCliente(e.target.value)}>
                <option value="">Escolha o cliente…</option>
                {contatos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!cliente || ocupado || mudou}
                onClick={() =>
                  iniciar(async () => {
                    const r = await inscreverCliente(id, cliente);
                    if (r.erro) return setAviso({ ok: false, texto: r.erro });
                    setCliente("");
                    setAviso({ ok: true, texto: "Pronto: cada passo virou uma tarefa no CRM, na data certa." });
                  })
                }
              >
                Começar hoje
              </button>
            </div>
            {mudou && <p className="mt-1 text-[12px] text-ink-faint">Salve as mudanças antes de incluir clientes.</p>}
          </div>
        )}
        {aviso && <p role="status" className={`mt-2 text-[12.5px] font-semibold ${aviso.ok ? "text-teal" : "text-coral"}`}>{aviso.texto}</p>}
      </section>

      <section className="card h-fit px-5 py-4">
        <p className="mb-2 text-[14px] font-bold">▶ Simulação: como o cliente vive isso</p>
        {falas.length ? <Conversa falas={falas} /> : <p className="rounded-xl bg-surface-soft px-4 py-8 text-center text-[13px] text-ink-faint">Toque em “Avançar um passo” e veja a conversa acontecer.</p>}
        {respondeu && <p className="mt-2 rounded-lg bg-teal/10 px-3 py-2 text-[12.5px] font-semibold">✅ Cliente respondeu: a sequência para e as próximas tarefas saem da lista.</p>}
        {!respondeu && sim >= passos.length && sim > 0 && <p className="mt-2 rounded-lg bg-surface-soft px-3 py-2 text-[12.5px]">Fim da sequência sem resposta. Não insista além disso.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {!respondeu && sim < passos.length && <button type="button" className="btn btn-primary btn-sm" onClick={() => setSim((n) => n + 1)}>⏭ Avançar um passo</button>}
          {!respondeu && sim > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRespondeu(true)}>💬 O cliente respondeu</button>}
          {(sim > 0 || respondeu) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSim(0); setRespondeu(false); }}>↺ Recomeçar</button>}
        </div>
      </section>
    </div>
  );
}

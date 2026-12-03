"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Plus, Sparkles, X } from "lucide-react";
import { AVISO_IA } from "@/lib/aviso-ia";
import type { explicacoesOp, MotivoOp } from "@/lib/oportunidades";
import { criarOportunidade, historicoDoCliente, preencherOportunidade, type Historico } from "./actions";

type Contato = { id: string; nome: string; telefone: string | null };

const QUANDO = [
  { id: "hoje", nome: "Hoje" },
  { id: "amanha", nome: "Amanhã" },
  { id: "semana", nome: "Semana que vem" },
] as const;

function Passo({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-t border-border pt-4">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2fbf9f] to-[#8b7fe8] text-[13px] font-extrabold text-white">{n}</span>
      <div className="min-w-0 flex-1">
        <p className="mb-2 text-[13.5px] font-bold">{titulo}</p>
        {children}
      </div>
    </div>
  );
}

export default function AssistenteOportunidade({ contatos, tipos, clienteInicial = "" }: { contatos: Contato[]; tipos: ReturnType<typeof explicacoesOp>; clienteInicial?: string }) {
  const [aberto, setAberto] = useState(!!clienteInicial);
  const [cliente, setCliente] = useState("");
  const [historico, setHistorico] = useState<Historico | null>(null);
  const [motivo, setMotivo] = useState<MotivoOp>("cross_sell");
  const [mensagem, setMensagem] = useState("");
  const [quando, setQuando] = useState<(typeof QUANDO)[number]["id"]>("hoje");
  const [aviso, setAviso] = useState("");
  const [feito, setFeito] = useState(false);
  const [gerando, gerar] = useTransition();
  const [salvando, salvar] = useTransition();
  const pedido = useRef("");

  function escolher(id: string) {
    pedido.current = id;
    setCliente(id);
    setHistorico(null);
    setMensagem("");
    setAviso("");
    setFeito(false);
    if (!id) return;
    gerar(async () => {
      const h = await historicoDoCliente(id);
      if (pedido.current !== id) return;
      setHistorico(h);
      if (h) setMotivo((h.diasSemFalar ?? 0) > 30 ? "prazo_vencido" : h.compras.length + h.atendimentos.length > 3 ? "upsell" : "cross_sell");
    });
  }

  function abrir() {
    setAberto(true);
    if (clienteInicial) escolher(clienteInicial);
  }

  if (!aberto)
    return (
      <button type="button" onClick={abrir} className="btn btn-primary btn-md mb-4">
        <Plus size={16} /> Criar oportunidade
      </button>
    );

  return (
    <section className="card mb-4 flex flex-col gap-4 px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-extrabold">Criar oportunidade</h2>
        <button type="button" onClick={() => setAberto(false)} className="btn btn-ghost btn-sm" aria-label="Fechar">
          <X size={15} /> Fechar
        </button>
      </div>

      <Passo n={1} titulo="Quem você quer chamar?">
        <select className="select w-full max-w-[420px]" aria-label="Cliente" value={cliente} onChange={(e) => escolher(e.target.value)}>
          <option value="">Escolha o cliente…</option>
          {contatos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
        {cliente && !historico && <p className="mt-2 text-[12.5px] text-ink-soft">Lendo o histórico…</p>}
        {historico && (
          <div className="mt-2 flex flex-wrap gap-2 text-[12.5px]">
            <span className="rounded-full bg-surface-soft px-3 py-1"><b>{historico.compras.length}</b> pedidos recentes</span>
            <span className="rounded-full bg-surface-soft px-3 py-1"><b>{historico.atendimentos.length}</b> atendimentos recentes</span>
            <span className="rounded-full bg-surface-soft px-3 py-1"><b>{historico.gasto.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b> já pago</span>
            {historico.diasSemFalar !== null && <span className="rounded-full bg-surface-soft px-3 py-1"><b>{historico.diasSemFalar}</b> dias sem contato</span>}
          </div>
        )}
      </Passo>

      <Passo n={2} titulo="Que tipo de oportunidade?">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {tipos.map((t) => (
            <button key={t.id} type="button" aria-pressed={motivo === t.id} onClick={() => setMotivo(t.id)} className={`rounded-xl border px-3.5 py-3 text-left ${motivo === t.id ? "border-purple shadow-[0_0_0_1px_var(--purple)]" : "border-border hover:border-purple/50"}`}>
              <p className="text-[13px] font-extrabold">{t.nome}</p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-soft">{t.texto}</p>
              <p className="mt-1.5 text-[11.5px] leading-snug text-ink-faint">Exemplo: {t.exemplo}</p>
            </button>
          ))}
        </div>
      </Passo>

      <Passo n={3} titulo="Mensagem">
        <textarea className="input min-h-[90px] w-full" aria-label="Mensagem" value={mensagem} maxLength={1000} onChange={(e) => setMensagem(e.target.value)} placeholder="Escreva ou toque em Preencher com IA" />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!cliente || gerando}
            className={`btn btn-primary btn-sm ${gerando ? "btn-loading" : ""}`}
            onClick={() =>
              gerar(async () => {
                const id = cliente;
                setAviso("");
                const r = await preencherOportunidade(id, motivo);
                if (pedido.current !== id) return;
                if (r.texto) setMensagem(r.texto);
                else setAviso(r.erro ?? "");
              })
            }
          >
            <Sparkles size={14} /> Preencher com IA
          </button>
          <p className="text-[12px] text-ink-soft">A IA lê pedidos, atendimentos, a última conversa e o catálogo. {AVISO_IA}</p>
        </div>
      </Passo>

      <Passo n={4} titulo="Quando chamar?">
        <div className="flex flex-wrap gap-2">
          {QUANDO.map((q) => (
            <button key={q.id} type="button" aria-pressed={quando === q.id} onClick={() => setQuando(q.id)} className={`btn btn-sm ${quando === q.id ? "btn-primary" : "btn-secondary"}`}>
              {q.nome}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-ink-soft">Nada é enviado sozinho. A oportunidade entra na lista e vira uma tarefa no CRM na data escolhida.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!cliente || !mensagem.trim() || salvando}
            className={`btn btn-primary btn-md ${salvando ? "btn-loading" : ""}`}
            onClick={() =>
              salvar(async () => {
                const r = await criarOportunidade({ contactId: cliente, motivo, mensagem, quando });
                if (r.erro) return setAviso(r.erro);
                setCliente("");
                setHistorico(null);
                setMensagem("");
                setFeito(true);
              })
            }
          >
            Criar oportunidade
          </button>
          {cliente && (
            <Link href={`/clientes/${cliente}`} className="text-[12.5px] font-bold text-purple">
              Abrir a ficha do cliente →
            </Link>
          )}
        </div>
        {aviso && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-coral">{aviso}</p>}
        {feito && <p role="status" className="mt-2 text-[12.5px] font-semibold text-teal">Oportunidade criada. Ela está na lista abaixo.</p>}
      </Passo>
    </section>
  );
}

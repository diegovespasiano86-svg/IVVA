"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, Volume2, VolumeX } from "lucide-react";
import { brl, ROTULO_STATUS, textoPrazo } from "@/lib/vendas";
import AtivarPush from "@/components/ativar-push";
import { acaoPedido } from "./actions";

type Item = { nome: string; qtd: number; preco_unit: number; obs?: string | null; taxa?: boolean };
export type PedidoCard = {
  id: string;
  numero: number;
  tipo: "pedido" | "orcamento";
  itens: Item[];
  descricao: string | null;
  observacao: string | null;
  valor: number;
  entrega_tipo: "retirada" | "entrega" | null;
  endereco: string | null;
  pagamento: "online" | "pix_loja" | "na_entrega" | "a_combinar";
  pagamento_status: "pendente" | "pago" | "a_receber" | "estornado";
  status: string;
  exige_aprovacao: boolean;
  prazo_min: number | null;
  motivo_recusa: string | null;
  reembolso_pendente: boolean;
  assumido_nome: string | null;
  venda_sem_registro: string | null;
  criado_em: string;
  atualizado_em: string;
  contact_id: string | null;
  conversation_id: string | null;
  contacts: { nome: string | null; telefone: string | null } | null;
};

const CAMPO = "w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]";
const MOTIVOS = ["Item esgotado", "Estamos fechados", "Fora da área de entrega", "Não conseguimos atender agora"];

// Preferência do aparelho (som ligado): só conveniência, funciona sem armazenamento.
const EVENTO_SOM = "ivva-pedidos-som";
const lerSom = () => {
  try {
    return localStorage.getItem("ivva-pedidos-som") === "1";
  } catch {
    return false;
  }
};
const assinarSom = (cb: () => void) => {
  window.addEventListener(EVENTO_SOM, cb);
  return () => window.removeEventListener(EVENTO_SOM, cb);
};

const minutosDesde = (iso: string, agora: number) => Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60000));
const tempoCurto = (min: number) => (min < 1 ? "agora" : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 1440)} d`);

function pagamentoRotulo(p: PedidoCard): { texto: string; cor: string } {
  if (p.pagamento_status === "pago") return { texto: "Pago ✅", cor: "bg-emerald-100 text-emerald-800" };
  if (p.pagamento_status === "estornado") return { texto: "Devolver ao cliente", cor: "bg-coral/15 text-coral" };
  if (p.pagamento === "pix_loja") return { texto: "Pix: conferir no banco", cor: "bg-amber/20 text-[#7a4a00]" };
  if (p.pagamento === "na_entrega" || p.pagamento_status === "a_receber") return { texto: "Pagar na entrega/retirada", cor: "bg-blue/15 text-[#1d4c9e]" };
  if (p.pagamento === "online") return { texto: "Aguardando pagamento", cor: "bg-amber/20 text-[#7a4a00]" };
  return { texto: "Pagamento a combinar", cor: "bg-surface text-ink-soft" };
}

/** Bipe curto gerado no navegador (sem arquivo de áudio). Só toca depois de o usuário ter interagido com a página. */
function bipe(ctxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (ctxRef.current ??= new AC());
    if (ctx.state === "suspended") void ctx.resume();
    [0, 0.22, 0.44].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = i === 2 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* sem som neste aparelho */
  }
}

export default function FilaPedidos({ pedidos, prazoMin, tempoPreparo }: { pedidos: PedidoCard[]; prazoMin: number; tempoPreparo: number }) {
  const router = useRouter();
  const [agora, setAgora] = useState(() => Date.now());
  const som = useSyncExternalStore(assinarSom, lerSom, () => false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const vistos = useRef<Set<string> | null>(null);

  // Atualiza a fila sozinha e o relógio dos cartões.
  useEffect(() => {
    const id = setInterval(() => {
      setAgora(Date.now());
      if (document.visibilityState === "visible") router.refresh();
    }, 15000);
    return () => clearInterval(id);
  }, [router]);

  const novos = useMemo(() => pedidos.filter((p) => p.status === "novo"), [pedidos]);
  const atrasados = novos.filter((p) => minutosDesde(p.atualizado_em, agora) >= prazoMin);

  // Pedido novo (que ainda não tinha aparecido) = som, vibração e aviso do navegador. Atrasado = repete a cada atualização.
  useEffect(() => {
    const ids = new Set(novos.map((p) => p.id));
    const antes = vistos.current;
    vistos.current = ids;
    if (antes === null) return;
    const chegou = novos.filter((p) => !antes.has(p.id));
    if (chegou.length > 0) {
      if (som) bipe(audio);
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState === "hidden") {
        try {
          new Notification(`Novo pedido #${chegou[0].numero}`, { body: chegou[0].contacts?.nome ?? "Cliente", tag: "pedido-novo" });
        } catch {}
      }
    } else if (atrasados.length > 0 && som) bipe(audio);
  }, [novos, atrasados.length, som]);

  // O número de pendentes aparece na aba do navegador.
  useEffect(() => {
    const base = "Pedidos";
    document.title = novos.length > 0 ? `(${novos.length}) ${base}` : base;
    return () => {
      document.title = "ivva";
    };
  }, [novos.length]);

  const alternarSom = useCallback(() => {
    const novo = !som;
    try {
      localStorage.setItem("ivva-pedidos-som", novo ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event(EVENTO_SOM));
    if (novo) bipe(audio);
  }, [som]);

  const grupos: { chave: string; titulo: string; dica: string; tom: string; itens: PedidoCard[] }[] = [
    { chave: "novo", titulo: "Para aprovar", dica: "Precisam de uma pessoa agora.", tom: "border-coral/40 bg-[#fdece9]/60", itens: novos },
    { chave: "aguardando_cliente", titulo: "Orçamentos esperando o cliente", dica: "O valor já foi enviado.", tom: "border-blue/30", itens: pedidos.filter((p) => p.status === "aguardando_cliente") },
    { chave: "aguardando_pagamento", titulo: "Aguardando pagamento", dica: "Entram em “Para aprovar” quando o pagamento cair.", tom: "border-amber/40", itens: pedidos.filter((p) => p.status === "aguardando_pagamento") },
    { chave: "em_preparo", titulo: "Em preparo", dica: "Aprovados e em andamento.", tom: "border-purple/30", itens: pedidos.filter((p) => p.status === "em_preparo") },
    { chave: "pronto", titulo: "Prontos / saíram", dica: "Falta só entregar.", tom: "border-emerald-300", itens: pedidos.filter((p) => p.status === "pronto") },
  ];
  const concluidos = pedidos.filter((p) => ["entregue", "recusado", "cancelado"].includes(p.status)).reverse();

  if (pedidos.length === 0) return null;

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-wrap items-center gap-2 px-4 py-3">
        <p className="mr-auto text-[13.5px] font-bold">
          {novos.length > 0 ? (
            <span className="text-coral">{novos.length} {novos.length === 1 ? "pedido espera" : "pedidos esperam"} você{atrasados.length > 0 ? ` · ${atrasados.length} passou do prazo` : ""}</span>
          ) : (
            <span className="text-emerald-700">Tudo em dia ✅</span>
          )}
        </p>
        <button type="button" onClick={alternarSom} className="btn btn-secondary btn-sm" aria-pressed={som}>
          {som ? <Volume2 size={14} /> : <VolumeX size={14} />} {som ? "Som ligado" : "Ligar som"}
        </button>
        <AtivarPush />
      </div>

      {msg && (
        <div role="status" className={`rounded-xl border px-4 py-2 text-[13px] font-semibold ${msg.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-coral/30 bg-[#fdece9] text-coral"}`}>
          {msg.texto}
        </div>
      )}

      {grupos.filter((g) => g.itens.length > 0).map((g) => (
        <section key={g.chave}>
          <h2 className="mb-1 text-[14px] font-extrabold">{g.titulo} <span className="text-ink-faint">({g.itens.length})</span></h2>
          <p className="mb-2 text-[12px] text-ink-faint">{g.dica}</p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {g.itens.map((p) => (
              <Cartao key={p.id} p={p} agora={agora} prazoMin={prazoMin} tempoPreparo={tempoPreparo} tom={g.tom} aoResponder={(r) => { setMsg({ ok: r.ok, texto: r.mensagem }); router.refresh(); }} />
            ))}
          </div>
        </section>
      ))}

      {concluidos.length > 0 && (
        <details className="card px-4 py-3">
          <summary className="cursor-pointer text-[13.5px] font-bold">Concluídos e recusados nas últimas 36 h ({concluidos.length})</summary>
          <ul className="mt-2 divide-y divide-border text-[13px]">
            {concluidos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <b>#{p.numero}</b> {p.contacts?.nome ?? "Cliente"} · {brl(Number(p.valor))} · <span className="text-ink-soft">{ROTULO_STATUS[p.status]}</span>
                {p.reembolso_pendente && <span className="rounded-full bg-coral/15 px-2 py-0.5 text-[11.5px] font-bold text-coral">Devolver {brl(Number(p.valor))}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Cartao({ p, agora, prazoMin, tempoPreparo, tom, aoResponder }: { p: PedidoCard; agora: number; prazoMin: number; tempoPreparo: number; tom: string; aoResponder: (r: { ok: boolean; mensagem: string }) => void }) {
  const [modo, setModo] = useState<null | "aprovar" | "recusar" | "orcamento">(null);
  const [prazo, setPrazo] = useState(String(p.prazo_min ?? tempoPreparo));
  const [motivo, setMotivo] = useState("");
  const [valor, setValor] = useState("");
  const [texto, setTexto] = useState("");
  const [pendente, iniciar] = useTransition();

  const min = minutosDesde(p.status === "novo" ? p.atualizado_em : p.criado_em, agora);
  const atrasado = p.status === "novo" && min >= prazoMin;
  const pg = pagamentoRotulo(p);
  const ehOrcamento = p.tipo === "orcamento";
  const pagoOuNao = p.pagamento_status === "pago";

  const rodar = (acao: string, dado: Record<string, unknown> = {}) =>
    iniciar(async () => {
      const r = await acaoPedido(p.id, acao, dado);
      setModo(null);
      aoResponder(r);
    });

  return (
    <article className={`card flex flex-col gap-2 border-2 px-4 py-3 ${atrasado ? "border-coral bg-[#fdece9]" : tom}`}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-extrabold">#{p.numero} · {p.contacts?.nome || p.contacts?.telefone || "Cliente"}</p>
          <p className="text-[12px] text-ink-faint">{ehOrcamento ? "Orçamento" : p.entrega_tipo === "entrega" ? "Entrega" : p.entrega_tipo === "retirada" ? "Retirada" : "Pedido"} · há {tempoCurto(min)}{atrasado ? ` · prazo de ${textoPrazo(prazoMin)} passou` : ""}</p>
        </div>
        {!ehOrcamento && <p className="shrink-0 text-[15px] font-extrabold">{brl(Number(p.valor))}</p>}
        {ehOrcamento && Number(p.valor) > 0 && <p className="shrink-0 text-[15px] font-extrabold">{brl(Number(p.valor))}</p>}
      </header>

      {ehOrcamento ? (
        <p className="whitespace-pre-wrap text-[13px]">{p.descricao}</p>
      ) : (
        <ul className="text-[13px]">
          {p.itens.map((i, k) => (
            <li key={k}>
              {i.qtd}x {i.nome}
              {i.obs ? <span className="text-ink-faint"> — {i.obs}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {p.endereco && <p className="text-[12.5px]"><b>Endereço:</b> {p.endereco}</p>}
      {p.observacao && <p className="text-[12.5px]"><b>Recado:</b> {p.observacao}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {!ehOrcamento && <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${pg.cor}`}>{pg.texto}</span>}
        {p.assumido_nome && <span className="rounded-full bg-surface px-2 py-0.5 text-[11.5px] font-bold text-ink-soft">{p.assumido_nome} cuidando</span>}
        {p.venda_sem_registro && <span className="rounded-full bg-amber/20 px-2 py-0.5 text-[11.5px] font-bold text-[#7a4a00]" title={p.venda_sem_registro}>Lançar a venda no Checkout</span>}
      </div>

      {modo === null && (
        <div className="mt-1 flex flex-wrap gap-2">
          {p.status === "novo" && !ehOrcamento && (
            <>
              <button type="button" disabled={pendente} className="btn btn-primary btn-sm" onClick={() => setModo("aprovar")}>Aprovar</button>
              <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => setModo("recusar")}>Recusar</button>
            </>
          )}
          {p.status === "novo" && ehOrcamento && (
            <>
              <button type="button" disabled={pendente} className="btn btn-primary btn-sm" onClick={() => setModo("orcamento")}>Enviar valor</button>
              <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => setModo("recusar")}>Não atendemos</button>
            </>
          )}
          {p.status === "aguardando_cliente" && (
            <>
              <button type="button" disabled={pendente} className="btn btn-primary btn-sm" onClick={() => rodar("cliente_aprovou")}>Cliente aprovou</button>
              <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => setModo("orcamento")}>Mudar valor</button>
              <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => rodar("cancelar", { motivo: "Cliente não aprovou" })}>Cliente recusou</button>
            </>
          )}
          {p.status === "em_preparo" && (
            <>
              <button type="button" disabled={pendente} className="btn btn-primary btn-sm" onClick={() => rodar("pronto")}>{ehOrcamento ? "Serviço pronto" : p.entrega_tipo === "entrega" ? "Saiu para entrega" : "Pronto para retirar"}</button>
              <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => rodar("entregue")}>Concluir</button>
            </>
          )}
          {p.status === "pronto" && (
            <button type="button" disabled={pendente} className="btn btn-primary btn-sm" onClick={() => rodar("entregue")}>Concluir (entregue)</button>
          )}
          {["novo", "em_preparo", "pronto"].includes(p.status) && !pagoOuNao && !ehOrcamento && p.pagamento !== "online" && (
            <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => rodar("recebi", { forma: p.pagamento === "pix_loja" ? "pix" : "dinheiro" })}>Recebi o pagamento</button>
          )}
          {["aguardando_pagamento", "em_preparo", "pronto"].includes(p.status) && (
            <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => setModo("recusar")}>Cancelar</button>
          )}
          {p.status === "novo" && !p.assumido_nome && (
            <button type="button" disabled={pendente} className="btn btn-secondary btn-sm" onClick={() => rodar("assumir")}>Vou cuidar</button>
          )}
          {p.conversation_id && (
            <Link href={`/conversas/${p.conversation_id}`} className="btn btn-secondary btn-sm"><MessageCircle size={13} /> Conversa</Link>
          )}
        </div>
      )}

      {modo === "aprovar" && (
        <div className="mt-1 flex flex-col gap-2 rounded-xl border border-border bg-surface p-3">
          <label className="text-[12.5px] font-semibold">
            Fica pronto em
            <select value={prazo} onChange={(e) => setPrazo(e.target.value)} className={`${CAMPO} mt-1`}>
              {[...new Set([10, 15, 20, 30, 40, 60, 90, 120, 240, 1440, tempoPreparo, Number(prazo)])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1440 ? "1 dia" : textoPrazo(n)}</option>)}
            </select>
          </label>
          <p className="text-[12px] text-ink-soft">{p.pagamento === "online" && !pagoOuNao && !p.reembolso_pendente ? "O link de pagamento vai para o cliente agora." : "O cliente recebe a confirmação no WhatsApp."}</p>
          <div className="flex gap-2">
            <button type="button" disabled={pendente} className="btn btn-primary btn-sm" onClick={() => rodar("aprovar", { prazo_min: Number(prazo) })}>{pendente ? "Enviando…" : "Aprovar e avisar"}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModo(null)}>Voltar</button>
          </div>
        </div>
      )}

      {modo === "recusar" && (
        <div className="mt-1 flex flex-col gap-2 rounded-xl border border-border bg-surface p-3">
          <div className="flex flex-wrap gap-1.5">
            {MOTIVOS.map((m) => (
              <button key={m} type="button" aria-pressed={motivo === m} onClick={() => setMotivo(m)} className={`btn btn-sm ${motivo === m ? "btn-primary" : "btn-secondary"}`}>{m}</button>
            ))}
          </div>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Motivo (o cliente vai ver)" className={CAMPO} />
          {pagoOuNao && <p className="text-[12px] font-semibold text-coral">O cliente já pagou {brl(Number(p.valor))}: o valor precisa ser devolvido por você.</p>}
          <div className="flex gap-2">
            <button type="button" disabled={pendente} className="btn btn-primary btn-sm" onClick={() => rodar(p.status === "novo" ? "recusar" : "cancelar", { motivo })}>{pendente ? "Enviando…" : p.status === "novo" ? "Recusar e avisar" : "Cancelar pedido"}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModo(null)}>Voltar</button>
          </div>
        </div>
      )}

      {modo === "orcamento" && (
        <div className="mt-1 flex flex-col gap-2 rounded-xl border border-border bg-surface p-3">
          <label className="text-[12.5px] font-semibold">
            Valor (R$)
            <input type="number" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} className={`${CAMPO} mt-1`} />
          </label>
          <label className="text-[12.5px] font-semibold">
            O que está incluso / prazo (opcional)
            <textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={400} className={`${CAMPO} mt-1`} />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={pendente || !(Number(valor) > 0)} className="btn btn-primary btn-sm" onClick={() => rodar("enviar_orcamento", { valor: Number(valor), texto })}>{pendente ? "Enviando…" : "Enviar ao cliente"}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModo(null)}>Voltar</button>
          </div>
        </div>
      )}
    </article>
  );
}

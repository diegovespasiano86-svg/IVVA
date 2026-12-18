"use client";

import { useState, useTransition } from "react";
import { conferirBloqueio, removerBloqueio, salvarBloqueio, type AcaoConflitos, type Conflito, type DadosBloqueio } from "./bloqueio-actions";

const TIPOS: { id: DadosBloqueio["tipo"]; nome: string; motivo: string }[] = [
  { id: "ferias", nome: "Férias", motivo: "férias" },
  { id: "recesso", nome: "Recesso / feriado", motivo: "recesso" },
  { id: "folga", nome: "Folga / atestado", motivo: "folga" },
  { id: "curso", nome: "Curso / evento", motivo: "um curso" },
  { id: "outro", nome: "Outro", motivo: "" },
];

const quandoFmt = (iso: string) =>
  `${new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" })} às ${new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`;

export function BloqueioForm({ profissionais, podeNegocioTodo, euId }: { profissionais: { id: string; nome: string }[]; podeNegocioTodo: boolean; euId: string | null }) {
  const [d, setD] = useState<DadosBloqueio>({
    quem: podeNegocioTodo ? (profissionais.length === 1 ? profissionais[0].id : "todos") : (euId ?? profissionais[0]?.id ?? ""),
    tipo: "ferias",
    diaInicio: "",
    diaFim: "",
    diaInteiro: true,
    horaInicio: "09:00",
    horaFim: "18:00",
    motivoInterno: "",
    informarMotivo: false,
    mensagemCliente: "férias",
  });
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [conflitos, setConflitos] = useState<Conflito[] | null>(null);
  const [acao, setAcao] = useState<AcaoConflitos>("avisar");
  const [indo, iniciar] = useTransition();
  const set = <K extends keyof DadosBloqueio>(k: K, v: DadosBloqueio[K]) => {
    setD((o) => ({ ...o, [k]: v }));
    setConflitos(null);
  };
  const dadosFinais = (): DadosBloqueio => ({ ...d, diaFim: d.diaFim || d.diaInicio });

  const conferir = () =>
    iniciar(async () => {
      setMsg(null);
      const r = await conferirBloqueio(dadosFinais());
      if (r.erro) return setMsg({ ok: false, texto: r.erro });
      if (r.conflitos.length === 0) return gravar("manter");
      setConflitos(r.conflitos);
    });

  const gravar = async (a: AcaoConflitos) => {
    const r = await salvarBloqueio(dadosFinais(), a);
    if (r.erro) return setMsg({ ok: false, texto: r.erro });
    setMsg({ ok: true, texto: r.texto ?? "Período bloqueado." });
    setConflitos(null);
    setD((o) => ({ ...o, diaInicio: "", diaFim: "", motivoInterno: "" }));
  };

  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="bl_quem" className="!mb-1">Quem fica ausente</label>
          <select id="bl_quem" className="select w-[170px]" value={d.quem} onChange={(e) => set("quem", e.target.value)}>
            {podeNegocioTodo && <option value="todos">Toda a empresa</option>}
            {profissionais.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="bl_tipo" className="!mb-1">Tipo</label>
          <select
            id="bl_tipo"
            className="select w-[160px]"
            value={d.tipo}
            onChange={(e) => {
              const t = TIPOS.find((x) => x.id === e.target.value)!;
              setD((o) => ({ ...o, tipo: t.id, mensagemCliente: t.motivo }));
              setConflitos(null);
            }}
          >
            {TIPOS.map((t) => (
              <option key={t.id} value={t.id}>{t.nome}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="bl_ini" className="!mb-1">{d.diaInteiro ? "Primeiro dia" : "Dia"}</label>
          <input id="bl_ini" type="date" className="input" value={d.diaInicio} onChange={(e) => set("diaInicio", e.target.value)} />
        </div>
        <div>
          <label htmlFor="bl_fim" className="!mb-1">{d.diaInteiro ? "Último dia" : "Até o dia"}</label>
          <input id="bl_fim" type="date" className="input" value={d.diaFim} min={d.diaInicio} onChange={(e) => set("diaFim", e.target.value)} />
        </div>
        {!d.diaInteiro && (
          <>
            <div>
              <label htmlFor="bl_hi" className="!mb-1">Das</label>
              <input id="bl_hi" type="time" className="input w-[110px]" value={d.horaInicio} onChange={(e) => set("horaInicio", e.target.value)} />
            </div>
            <div>
              <label htmlFor="bl_hf" className="!mb-1">Às</label>
              <input id="bl_hf" type="time" className="input w-[110px]" value={d.horaFim} onChange={(e) => set("horaFim", e.target.value)} />
            </div>
          </>
        )}
        <label className="flex items-center gap-2 pb-2 text-[13px] font-semibold">
          <input type="checkbox" checked={d.diaInteiro} onChange={(e) => set("diaInteiro", e.target.checked)} />
          Dia inteiro
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="bl_motivo" className="!mb-1">Motivo (só a equipe vê)</label>
          <input id="bl_motivo" className="input w-full" maxLength={300} placeholder="Ex.: férias do Alex, volta dia 06/01" value={d.motivoInterno} onChange={(e) => set("motivoInterno", e.target.value)} />
        </div>
        <div className="flex items-center gap-2 pb-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={d.informarMotivo}
            aria-label="Contar o motivo ao cliente"
            onClick={() => set("informarMotivo", !d.informarMotivo)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${d.informarMotivo ? "bg-teal" : "bg-border"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${d.informarMotivo ? "left-[22px]" : "left-0.5"}`} />
          </button>
          <span className="text-[13px] font-semibold">Contar o motivo ao cliente</span>
        </div>
      </div>

      {d.informarMotivo ? (
        <div className="mt-3 max-w-[460px]">
          <label htmlFor="bl_msg" className="!mb-1">O que o robô pode dizer como motivo</label>
          <input id="bl_msg" className="input w-full" maxLength={200} placeholder="Ex.: férias, recesso de Natal" value={d.mensagemCliente} onChange={(e) => set("mensagemCliente", e.target.value)} />
          <p className="mt-1 text-[12px] text-ink-faint">Só este texto vai para o cliente. O motivo acima continua só com a equipe.</p>
        </div>
      ) : (
        <p className="mt-2 text-[12px] text-ink-faint">Desligado: o robô só diz que {d.quem === "todos" ? "o negócio não atende" : "a pessoa não estará disponível"} no período, sem contar o motivo.</p>
      )}

      {conflitos && (
        <div className="mt-4 rounded-[12px] border border-border bg-surface-soft px-4 py-3">
          <p className="text-[13.5px] font-bold">Já há {conflitos.length} cliente(s) agendado(s) nesse período</p>
          <ul className="mt-1.5 max-h-[160px] overflow-auto text-[12.5px] text-ink-soft">
            {conflitos.map((c) => (
              <li key={c.id}>{c.cliente} · {quandoFmt(c.quando)}{c.servico ? ` · ${c.servico}` : ""} · com {c.profissional}</li>
            ))}
          </ul>
          <fieldset className="mt-3 space-y-1.5 text-[13px]">
            {([
              ["avisar", "Avisar os clientes pelo WhatsApp para remarcar (o horário continua até remarcarem)"],
              ["cancelar", "Cancelar esses horários e avisar os clientes"],
              ["manter", "Manter como está (sem avisar)"],
            ] as [AcaoConflitos, string][]).map(([v, t]) => (
              <label key={v} className="flex items-start gap-2">
                <input type="radio" name="bl_acao" className="mt-1" checked={acao === v} onChange={() => setAcao(v)} />
                <span>{t}</span>
              </label>
            ))}
          </fieldset>
          <p className="mt-2 text-[12px] text-ink-faint">O aviso pelo WhatsApp só sai para quem falou com você nas últimas 24 h.</p>
          <button type="button" disabled={indo} className={`btn btn-primary btn-md mt-3 ${indo ? "btn-loading" : ""}`} onClick={() => iniciar(() => gravar(acao))}>
            Confirmar bloqueio
          </button>
        </div>
      )}

      {!conflitos && (
        <button type="button" disabled={indo || !d.diaInicio} className={`btn btn-primary btn-md mt-4 ${indo ? "btn-loading" : ""}`} onClick={conferir}>
          Bloquear período
        </button>
      )}
      {msg && (
        <p role="status" className={`mt-3 rounded-[10px] px-3 py-2 text-[12.5px] font-semibold ${msg.ok ? "bg-teal/10 text-teal" : "bg-coral/10 text-coral"}`}>{msg.texto}</p>
      )}
    </div>
  );
}

export type BloqueioItem = { id: string; quem: string; periodo: string; tipo: string; motivoInterno: string | null; contaMotivo: boolean; podeRemover: boolean };

export function BloqueiosLista({ itens }: { itens: BloqueioItem[] }) {
  const [erro, setErro] = useState<string | null>(null);
  const [indo, iniciar] = useTransition();
  if (itens.length === 0) return <p className="mt-4 rounded-[10px] bg-surface-soft px-4 py-3 text-center text-[13px] text-ink-faint">Nenhum bloqueio previsto.</p>;
  return (
    <div className="mt-4">
      <p className="mb-1 text-[13px] font-bold">Bloqueios previstos</p>
      <ul>
        {itens.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 text-[13px] last:border-0">
            <span className="min-w-0">
              <b>{b.quem}</b> · {b.tipo} · {b.periodo}
              <span className="block text-[12px] text-ink-faint">
                {b.motivoInterno ? `${b.motivoInterno} · ` : ""}
                {b.contaMotivo ? "o cliente fica sabendo o motivo" : "motivo não é contado ao cliente"}
              </span>
            </span>
            {b.podeRemover && (
              <button type="button" disabled={indo} className="btn btn-secondary btn-sm" onClick={() => iniciar(async () => setErro((await removerBloqueio(b.id)).erro))}>
                Remover
              </button>
            )}
          </li>
        ))}
      </ul>
      {erro && <p role="status" className="mt-2 text-[12.5px] font-semibold text-coral">{erro}</p>}
    </div>
  );
}

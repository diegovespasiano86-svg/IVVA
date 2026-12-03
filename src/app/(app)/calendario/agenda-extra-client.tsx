"use client";

import { useState, useTransition } from "react";
import { avisarDaEspera, confirmarHorario, entrarNaEspera, sairDaEspera } from "./agenda-extra-actions";

type Retorno = { ok: boolean; texto: string } | null;
const Aviso = ({ r }: { r: Retorno }) => (r ? <p role="status" className={`mt-1 text-[12px] font-semibold ${r.ok ? "text-teal" : "text-coral"}`}>{r.texto}</p> : null);

export function BotaoConfirmar({ id }: { id: string }) {
  const [r, setR] = useState<Retorno>(null);
  const [indo, iniciar] = useTransition();
  return (
    <span className="flex flex-col items-end">
      <button type="button" disabled={indo || !!r?.ok} className={`btn btn-primary btn-sm ${indo ? "btn-loading" : ""}`} onClick={() => iniciar(async () => setR(await confirmarHorario(id)))}>
        {r?.ok ? "✓ Confirmado" : "Confirmar"}
      </button>
      <Aviso r={r} />
    </span>
  );
}

export function AcoesEspera({ id }: { id: string }) {
  const [r, setR] = useState<Retorno>(null);
  const [indo, iniciar] = useTransition();
  return (
    <span className="flex flex-col items-end">
      <span className="flex gap-1.5">
        <button type="button" disabled={indo} className="btn btn-primary btn-sm" onClick={() => iniciar(async () => setR(await avisarDaEspera(id)))}>Avisar que abriu vaga</button>
        <button type="button" disabled={indo} className="btn btn-secondary btn-sm" onClick={() => iniciar(() => sairDaEspera(id))}>Tirar</button>
      </span>
      <Aviso r={r} />
    </span>
  );
}

export function NovaEspera({ contatos, profissionais }: { contatos: { id: string; nome: string }[]; profissionais: { id: string; nome: string }[] }) {
  const [contato, setContato] = useState("");
  const [prof, setProf] = useState("");
  const [pref, setPref] = useState("");
  const [r, setR] = useState<Retorno>(null);
  const [indo, iniciar] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const x = await entrarNaEspera({ contactId: contato, professionalId: prof || null, preferencia: pref });
          setR(x);
          if (x.ok) { setContato(""); setPref(""); }
        });
      }}
    >
      <label className="min-w-[180px] flex-1 text-[12px] font-bold">Cliente
        <select required value={contato} onChange={(e) => setContato(e.target.value)} className="select mt-1">
          <option value="">Escolha…</option>
          {contatos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </label>
      {profissionais.length > 1 && (
        <label className="text-[12px] font-bold">Com quem
          <select value={prof} onChange={(e) => setProf(e.target.value)} className="select mt-1">
            <option value="">Qualquer um</option>
            {profissionais.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
      )}
      <label className="min-w-[160px] flex-1 text-[12px] font-bold">Preferência
        <input value={pref} onChange={(e) => setPref(e.target.value)} maxLength={160} placeholder="Ex.: quinta à tarde" className="input mt-1" />
      </label>
      <button type="submit" disabled={indo} className={`btn btn-secondary btn-md ${indo ? "btn-loading" : ""}`}>＋ Pôr na lista</button>
      <Aviso r={r} />
    </form>
  );
}

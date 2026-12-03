"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { distribuirEmRodizio, etiquetarPorPalavra } from "./organizacao-actions";

type Retorno = { ok: boolean; texto: string } | null;

const Aviso = ({ r }: { r: Retorno }) => (r ? <p role="status" className={`mt-1.5 text-[12.5px] font-semibold ${r.ok ? "text-teal" : "text-coral"}`}>{r.texto}</p> : null);

export function Rodizio({ semResponsavel, pessoas }: { semResponsavel: number; pessoas: number }) {
  const [confirmar, setConfirmar] = useState(false);
  const [r, setR] = useState<Retorno>(null);
  const [indo, iniciar] = useTransition();
  const pode = pessoas >= 2 && semResponsavel > 0;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px]">
          <b>Distribuir clientes em rodízio entre a equipe</b>
          <span className="block text-[12px] text-ink-soft">
            {pessoas < 2 ? "Precisa de pelo menos duas pessoas cadastradas na equipe." : `${semResponsavel} sem responsável · ${pessoas} pessoas. Quem já tem responsável não muda.`}
          </span>
        </p>
        {confirmar ? (
          <span className="flex gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmar(false)}>Voltar</button>
            <button type="button" disabled={indo} className={`btn btn-primary btn-sm ${indo ? "btn-loading" : ""}`} onClick={() => iniciar(async () => { setR(await distribuirEmRodizio()); setConfirmar(false); })}>
              Sim, dividir {Math.min(semResponsavel, 1000)}
            </button>
          </span>
        ) : (
          <button type="button" disabled={!pode} className="btn btn-secondary btn-sm" onClick={() => { setR(null); setConfirmar(true); }}>Distribuir agora</button>
        )}
      </div>
      <Aviso r={r} />
    </div>
  );
}

export function PorPalavra({ etiquetas }: { etiquetas: { id: string; nome: string }[] }) {
  const [palavra, setPalavra] = useState("");
  const [etiqueta, setEtiqueta] = useState(etiquetas[0]?.id ?? "");
  const [r, setR] = useState<Retorno>(null);
  const [indo, iniciar] = useTransition();
  return (
    <div>
      <p className="text-[13px]">
        <b>Etiquetar por palavra</b>
        <span className="block text-[12px] text-ink-soft">Quem escreveu a palavra nos últimos 90 dias ganha a etiqueta. Ex.: quem fala em “revender” ganha Revenda.</span>
      </p>
      {etiquetas.length === 0 ? (
        <Link href="/clientes/etiquetas" className="mt-1 inline-block text-[12.5px] font-bold text-purple">Crie a primeira etiqueta →</Link>
      ) : (
        <form className="mt-1.5 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); iniciar(async () => setR(await etiquetarPorPalavra(palavra, etiqueta))); }}>
          <input value={palavra} onChange={(e) => setPalavra(e.target.value)} placeholder="Palavra" aria-label="Palavra a procurar" minLength={3} maxLength={40} required className="input !w-[160px]" />
          <select value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} aria-label="Etiqueta" className="select !w-auto">
            {etiquetas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
          <button type="submit" disabled={indo} className={`btn btn-secondary btn-sm ${indo ? "btn-loading" : ""}`}>Aplicar</button>
        </form>
      )}
      <Aviso r={r} />
    </div>
  );
}

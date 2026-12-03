"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

/** Caixa "para que serve esta tela": passos curtos e atalhos. Fica recolhida depois que a pessoa toca em Ocultar. */
export default function Guia({
  id,
  titulo,
  texto,
  passos = [],
  atalhos = [],
}: {
  id: string;
  titulo: string;
  texto: string;
  passos?: { titulo: string; texto: string }[];
  atalhos?: { href: string; label: string }[];
}) {
  const chave = `ivva:guia:${id}`;
  const fechado = useSyncExternalStore(
    (cb) => {
      window.addEventListener("ivva:guia", cb);
      return () => window.removeEventListener("ivva:guia", cb);
    },
    () => {
      try {
        return localStorage.getItem(chave) === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );

  function alternar() {
    try {
      localStorage.setItem(chave, fechado ? "0" : "1");
    } catch {}
    window.dispatchEvent(new Event("ivva:guia"));
  }

  return (
    <section className="card mb-4 border-l-4 border-l-purple px-5 py-4 print:hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[14.5px] font-extrabold">{titulo}</h2>
          {!fechado && <p className="mt-0.5 text-[13px] leading-snug text-ink-soft">{texto}</p>}
        </div>
        <button type="button" onClick={alternar} aria-expanded={!fechado} className="btn btn-secondary btn-sm shrink-0">
          {fechado ? "Como funciona" : "Ocultar"}
        </button>
      </div>
      {!fechado && passos.length > 0 && (
        <ol className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {passos.map((p, i) => (
            <li key={p.titulo} className="rounded-xl border border-border bg-surface px-3.5 py-3">
              <span className="text-[15px] font-extrabold text-purple">{i + 1}</span>
              <p className="text-[13px] font-bold leading-tight">{p.titulo}</p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-soft">{p.texto}</p>
            </li>
          ))}
        </ol>
      )}
      {!fechado && atalhos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {atalhos.map((a) => (
            <Link key={a.href} href={a.href} className="btn btn-secondary btn-sm">
              {a.label} →
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

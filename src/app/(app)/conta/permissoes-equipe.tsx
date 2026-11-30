"use client";

import { useState, useTransition } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { AREAS, MODELOS, nivelDe, type Area, type Nivel } from "@/lib/permissoes";
import { salvarPermissoes } from "./permissoes-actions";

/** "O que esta pessoa pode fazer": modelo pronto ou escolha área por área, salvando na hora. */
export default function PermissoesEquipe({ alvo, id, nome, permissoes }: { alvo: "usuario" | "convite"; id: string; nome: string; permissoes: unknown }) {
  const [valores, setValores] = useState<Record<Area, Nivel>>(
    () => Object.fromEntries(AREAS.map((a) => [a.id, nivelDe(permissoes, a.id)])) as Record<Area, Nivel>,
  );
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const modelo = MODELOS.find((m) => AREAS.every((a) => m.valores[a.id] === valores[a.id]));

  const gravar = (novos: Record<Area, Nivel>) => {
    const antes = valores;
    setValores(novos);
    setAviso(null);
    iniciar(async () => {
      const r = await salvarPermissoes(alvo, id, novos);
      if (r.erro) {
        setValores(antes);
        setAviso({ ok: false, texto: r.erro });
      } else setAviso({ ok: true, texto: "Salvo." });
    });
  };

  const chip = (ligado: boolean) =>
    `rounded-full border px-3 py-1 text-[12px] font-bold disabled:opacity-60 ${ligado ? "border-purple bg-purple/10 text-purple" : "border-border text-ink-soft"}`;

  return (
    <details open className="group mt-1.5 w-full">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[12.5px] font-bold text-purple [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal size={14} aria-hidden /> O que pode fazer: {modelo?.nome ?? "Personalizado"}
        <ChevronDown size={14} aria-hidden className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2.5 border-t border-border pt-3">
        <p className="mb-1.5 text-[12px] font-bold">Comece por um modelo</p>
        <div className="flex flex-wrap gap-1.5">
          {MODELOS.map((m) => (
            <button key={m.id} type="button" disabled={salvando} aria-pressed={modelo?.id === m.id} title={m.explica} onClick={() => gravar(m.valores)} className={chip(modelo?.id === m.id)}>
              {m.nome}
            </button>
          ))}
        </div>
        {modelo && <p className="mt-1 text-[12px] text-ink-soft">{modelo.explica}</p>}

        <div className="mt-3 flex flex-col divide-y divide-border">
          {AREAS.map((a) => (
            <div key={a.id} role="group" aria-label={`${a.nome} de ${nome}`} className="py-2.5">
              <p className="text-[12.5px] font-bold">{a.nome}</p>
              <p className="mb-1.5 text-[11.5px] text-ink-faint">{a.explica}</p>
              <div className="flex flex-wrap gap-1.5">
                {a.opcoes.map((o) => (
                  <button key={o.valor} type="button" disabled={salvando} aria-pressed={valores[a.id] === o.valor} onClick={() => gravar({ ...valores, [a.id]: o.valor })} className={chip(valores[a.id] === o.valor)}>
                    {o.rotulo}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-1 text-[11.5px] text-ink-faint">Convidar pessoas, plano, créditos, WhatsApp e integrações ficam sempre só com o administrador.</p>
        {aviso && (
          <p role="status" className={`mt-2 text-[12.5px] font-semibold ${aviso.ok ? "text-teal" : "text-coral"}`}>
            {aviso.texto}
          </p>
        )}
      </div>
    </details>
  );
}

"use client";

import { useEffect } from "react";
import Portal from "@/components/portal";
import { termosDoSegmento } from "@/lib/termos";
import { getSegmento } from "@/lib/segmentos";

/** Confirmação antes de definir o tipo de negócio: a escolha muda a personalização do sistema todo. */
export default function ConfirmaNegocio({ segmento, onConfirmar, onVoltar }: { segmento: string; onConfirmar: () => void; onVoltar: () => void }) {
  const nome = getSegmento(segmento)?.nome ?? "este tipo de negócio";
  const t = termosDoSegmento(segmento);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onVoltar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onVoltar]);

  return (
    <Portal>
      <div className="fixed inset-0 z-[70] flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-labelledby="confirma-negocio">
        <button type="button" aria-label="Voltar" className="absolute inset-0 bg-ink-deep/60" onClick={onVoltar} />
        <div className="relative max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-2xl bg-surface p-6 text-ink shadow-[0_24px_64px_-12px_rgba(20,18,27,0.5)]">
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-purple">Confirme a escolha</p>
          <h2 id="confirma-negocio" className="mt-1 text-[19px] font-extrabold leading-tight">O seu negócio é: {nome}?</h2>
          <p className="mt-2 text-[13.5px] leading-snug text-ink-soft">Essa escolha muda a personalização do sistema inteiro:</p>
          <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[13px] leading-snug">
            <li>
              Os nomes usados nas telas: <b>{t.cliente}</b>, <b>{t.profissional}</b>, <b>{t.agendamento}</b> e <b>{t.servico}</b>.
            </li>
            <li>O modelo de textos que o robô usa como ponto de partida passa a ser o desse segmento.</li>
            <li>Nada que você já escreveu é apagado.</li>
          </ul>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onVoltar} className="btn btn-secondary btn-md">
              Voltar e escolher outro
            </button>
            <button type="button" onClick={onConfirmar} autoFocus className="btn btn-primary btn-md">
              Sim, confirmar
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

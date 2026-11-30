"use client";

import { useRef } from "react";
import { CalendarSync } from "lucide-react";
import GooglePassos from "./google-passos";

/** Ao tocar em conectar, mostra o passo a passo antes de ir para o Google. */
export default function ConectarGoogle() {
  const janela = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="btn btn-primary btn-md w-fit" onClick={() => janela.current?.showModal()}>
        <CalendarSync size={16} aria-hidden /> Conectar Google Agenda
      </button>
      <dialog ref={janela} aria-labelledby="conectar-google-titulo" className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[18px] border border-border bg-surface p-5 text-ink backdrop:bg-black/50">
        <p id="conectar-google-titulo" className="text-[16px] font-extrabold">
          Antes de conectar
        </p>
        <p className="mb-3 text-[12.5px] text-ink-soft">3 passos, menos de 1 minuto.</p>
        <GooglePassos />
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-ghost btn-md" onClick={() => janela.current?.close()}>
            Agora não
          </button>
          <a href="/api/google-agenda/conectar" className="btn btn-primary btn-md">
            Continuar para o Google
          </a>
        </div>
      </dialog>
    </>
  );
}

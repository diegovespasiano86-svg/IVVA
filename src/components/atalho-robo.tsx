"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { TriangleAlert } from "lucide-react";
import { desconectarWhatsApp } from "@/app/(app)/conta/actions";

type RoboStatus = "ativo" | "pausado" | "sem-whatsapp";

const ROTULO: Record<RoboStatus, string> = {
  ativo: "Robô ativo",
  pausado: "Robô pausado",
  "sem-whatsapp": "WhatsApp desconectado",
};

const COR: Record<RoboStatus, string> = {
  ativo: "animate-pulse bg-[#3ddbb4]",
  pausado: "bg-[#ffb648]",
  "sem-whatsapp": "bg-[#ff7a6b]",
};

const PILULA = "mr-1 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-white/10 text-[12.5px] font-bold hover:bg-white/15";

/**
 * Atalho do robô no topo. Conectado: o clique pede confirmação no meio da tela
 * e desconecta o WhatsApp. Desconectado: leva para Canais, para conectar.
 */
export default function AtalhoRobo({ status }: { status: RoboStatus }) {
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState(false);
  const [saindo, iniciar] = useTransition();

  useEffect(() => {
    if (!confirmando) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saindo) setConfirmando(false);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [confirmando, saindo]);

  if (status === "sem-whatsapp") {
    return (
      <Link
        href="/canais"
        title="WhatsApp não conectado: o robô ainda não atende. Clique para conectar."
        className={`${PILULA} hidden px-3 py-1.5 sm:flex`}
      >
        <span className={`h-2 w-2 rounded-full ${COR[status]}`} />
        {ROTULO[status]}
      </Link>
    );
  }

  function confirmar() {
    setErro(false);
    iniciar(async () => {
      try {
        await desconectarWhatsApp();
        setConfirmando(false);
      } catch {
        setErro(true);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setErro(false);
          setConfirmando(true);
        }}
        title={`${ROTULO[status]}. Clique para desconectar.`}
        aria-label={`${ROTULO[status]}. Desconectar o robô`}
        aria-haspopup="dialog"
        className={`${PILULA} flex h-8 w-8 justify-center sm:h-auto sm:w-auto sm:px-3 sm:py-1.5`}
      >
        <span className={`h-2 w-2 rounded-full ${COR[status]}`} />
        <span className="hidden sm:inline">{ROTULO[status]}</span>
      </button>

      {confirmando &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center px-4"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="desconectar-titulo"
            aria-describedby="desconectar-texto"
          >
            <button
              type="button"
              className="absolute inset-0 bg-ink-deep/60"
              aria-label="Cancelar"
              tabIndex={-1}
              disabled={saindo}
              onClick={() => setConfirmando(false)}
            />
            <div className="relative w-full max-w-[420px] rounded-2xl bg-surface p-6 text-center text-ink shadow-[0_24px_64px_-12px_rgba(20,18,27,0.5)]">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#fdece9] text-coral">
                <TriangleAlert size={24} />
              </span>
              <h2 id="desconectar-titulo" className="text-[17px] font-extrabold">
                Tem certeza que deseja desconectar?
              </h2>
              <p id="desconectar-texto" className="mt-2 text-[13.5px] text-ink-soft">
                O WhatsApp será desconectado e o robô vai parar de atender seus clientes. Para voltar, será preciso
                conectar o número novamente em Canais.
              </p>
              {erro && (
                <p role="alert" className="mt-3 text-[12.5px] font-semibold text-coral">
                  Não foi possível desconectar. Tente novamente.
                </p>
              )}
              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
                <button
                  type="button"
                  autoFocus
                  disabled={saindo}
                  onClick={() => setConfirmando(false)}
                  className="btn btn-secondary btn-md justify-center"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saindo}
                  onClick={confirmar}
                  className="btn btn-md justify-center bg-coral text-white disabled:opacity-60"
                >
                  {saindo ? "Desconectando…" : "Sim, desconectar"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

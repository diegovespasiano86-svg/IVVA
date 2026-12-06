"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { CHAVE_PCT, EVENTO_PCT } from "@/components/implantacao-pilula";
import { createPortal } from "react-dom";
import { TriangleAlert } from "lucide-react";
import { desconectarWhatsApp } from "@/app/(app)/conta/actions";
import { pausarRobo } from "@/app/(app)/robo/actions";

type RoboStatus = "ativo" | "pausado" | "sem-whatsapp";

const ROTULO: Record<RoboStatus, string> = {
  ativo: "Robô ligado",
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
 * Atalho do robô no topo. Conectado: o clique abre um menu com Pausar/Retomar e, separado,
 * Desconectar (que ainda pede confirmação no meio da tela). Desconectado: leva para Canais.
 */
function assinarPct(cb: () => void) {
  window.addEventListener(EVENTO_PCT, cb);
  return () => window.removeEventListener(EVENTO_PCT, cb);
}
function lerPct(): number {
  try {
    const v = Number(sessionStorage.getItem(CHAVE_PCT));
    return Number.isFinite(v) && v > 0 ? v : 100;
  } catch {
    return 100;
  }
}

export default function AtalhoRobo({ status }: { status: RoboStatus }) {
  const pctImplantacao = useSyncExternalStore(assinarPct, lerPct, () => 100);
  // Ligado, mas com o cadastro incompleto: amarelo e honesto (o robô só sabe o que está cadastrado).
  const aprendendo = status === "ativo" && pctImplantacao < 100;
  const rotuloAtual = aprendendo ? `Robô ligado · aprendendo (${pctImplantacao}%)` : ROTULO[status];
  const corAtual = aprendendo ? "bg-[#ffb648]" : COR[status];
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState(false);
  const [saindo, iniciar] = useTransition();
  const [menu, setMenu] = useState(false);
  const [pausando, iniciarPausa] = useTransition();
  const [erroPausa, setErroPausa] = useState("");
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", fora);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);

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
      <div ref={caixa} className="relative">
        <button
          type="button"
          onClick={() => {
            setErroPausa("");
            setMenu((m) => !m);
          }}
          title={`${rotuloAtual}.${aprendendo ? " O cadastro do negócio ainda não está completo: ele pode errar. " : " "}Clique para pausar, retomar ou desconectar.`}
          aria-label={`${rotuloAtual}. Abrir opções do robô`}
          aria-haspopup="menu"
          aria-expanded={menu}
          className={`${PILULA} flex h-8 w-8 justify-center sm:h-auto sm:w-auto sm:px-3 sm:py-1.5`}
        >
          <span className={`h-2 w-2 rounded-full ${corAtual}`} />
          <span className="hidden sm:inline">{rotuloAtual}</span>
        </button>
        {menu && (
          <div role="menu" className="absolute right-0 top-10 z-[65] w-[260px] rounded-2xl border border-border bg-surface p-1.5 text-left text-ink shadow-[0_24px_48px_-16px_rgba(20,18,27,0.45)]">
            <button
              type="button"
              role="menuitem"
              disabled={pausando}
              onClick={() =>
                iniciarPausa(async () => {
                  const r = await pausarRobo(status === "ativo");
                  if (r.erro) setErroPausa(r.erro);
                  else setMenu(false);
                })
              }
              className="block w-full rounded-xl px-3 py-2 text-left text-[13.5px] font-bold hover:bg-surface-soft disabled:opacity-60"
            >
              {pausando ? "Um instante…" : status === "ativo" ? "⏸ Pausar o robô" : "▶ Retomar o robô"}
              <small className="block text-[12px] font-medium text-ink-soft">
                {status === "ativo"
                  ? "As conversas abertas e as novas vão para a sua equipe. O WhatsApp continua conectado."
                  : "O robô volta a responder as conversas novas."}
              </small>
            </button>
            {erroPausa && (
              <p role="alert" className="px-3 pb-1 text-[12px] font-semibold text-coral">
                {erroPausa}
              </p>
            )}
            <div className="my-1 border-t border-border" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                setErro(false);
                setConfirmando(true);
              }}
              className="block w-full rounded-xl px-3 py-2 text-left text-[13px] font-bold text-coral hover:bg-[#fdece9]"
            >
              Desconectar o WhatsApp…
            </button>
          </div>
        )}
      </div>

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

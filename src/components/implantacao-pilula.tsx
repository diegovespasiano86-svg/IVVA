"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

const CHAVE = "ivva-implantacao-pilula-fechada";
export const CHAVE_PCT = "ivva-implantacao-pct";
export const EVENTO_PCT = "ivva:implantacao-pct";

// Some na própria implantação, no Início (que já tem a faixa no topo), na caixa de atendimento e na ajuda.
const ESCONDE = (p: string) => p === "/dashboard" || p.startsWith("/dashboard/boas-vindas") || p.startsWith("/conversas") || p.startsWith("/ajuda");

export default function ImplantacaoPilula({ pct, titulo, href }: { pct: number; titulo: string; href: string }) {
  const pathname = usePathname();
  const [fechada, setFechada] = useState(true);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lê localStorage só no navegador
      setFechada(localStorage.getItem(CHAVE) === new Date().toDateString());
    } catch {
      setFechada(false);
    }
  }, []);

  useEffect(() => {
    // o atalho do robô, no topo, mostra "aprendendo (xx%)" enquanto a implantação não chega a 100%
    try {
      sessionStorage.setItem(CHAVE_PCT, String(pct));
      window.dispatchEvent(new Event(EVENTO_PCT));
    } catch {}
  }, [pct]);

  if (pct >= 100 || fechada || ESCONDE(pathname)) return null;

  return (
    <>
    {/* espaço no fim da tela: a pílula flutuante nunca cobre a última linha ou botão */}
    <div aria-hidden className="h-16" />
    <div className="ip-pilula">
      <Link href={href} className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0">
          <small>Implantação {pct}%</small>
          <b className="block truncate">Continuar: {titulo} →</b>
        </span>
      </Link>
      <button
        type="button"
        aria-label="Esconder por hoje"
        onClick={() => {
          setFechada(true);
          try {
            localStorage.setItem(CHAVE, new Date().toDateString());
          } catch {}
        }}
        className="rounded-full p-1 text-white/70 hover:bg-white/15 hover:text-white"
      >
        <X size={14} />
      </button>
    </div>
    </>
  );
}

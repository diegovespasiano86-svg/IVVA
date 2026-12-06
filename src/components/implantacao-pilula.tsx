"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

const CHAVE = "ivva-implantacao-pilula-fechada";
export const CHAVE_PCT = "ivva-implantacao-pct";
export const EVENTO_PCT = "ivva:implantacao-pct";

// Some na própria implantação, no Início (que já tem a faixa no topo), na caixa de atendimento e na ajuda.
const ESCONDE = (p: string) => p === "/dashboard" || p.startsWith("/dashboard/boas-vindas") || p.startsWith("/conversas") || p.startsWith("/ajuda");

export default function ImplantacaoPilula({ pct, titulo, href }: { pct: number; titulo: string; href: string }) {
  const pathname = usePathname();
  const veioDaTrilha = Boolean(useSearchParams().get("de"));
  const [festa, setFesta] = useState(false);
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

  useEffect(() => {
    // comemora uma única vez, quando a implantação chega a 100% depois de ter ficado incompleta
    try {
      const ultimo = localStorage.getItem("ivva-implantacao-ultimo");
      if (pct >= 100 && ultimo !== null && Number(ultimo) < 100 && !localStorage.getItem("ivva-implantacao-festa")) {
        localStorage.setItem("ivva-implantacao-festa", "1");
        // eslint-disable-next-line react-hooks/set-state-in-effect -- depende do localStorage
        setFesta(true);
      }
      localStorage.setItem("ivva-implantacao-ultimo", String(pct));
    } catch {}
  }, [pct]);

  if (festa) {
    return (
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="ip-festa-t" onClick={() => setFesta(false)}>
        <div className="max-w-[420px] rounded-2xl bg-white p-6 text-center text-[#1a1726] shadow-2xl" onClick={(e) => e.stopPropagation()}>
          <p className="text-[34px]" aria-hidden="true">🎉✨💜🤖</p>
          <h3 id="ip-festa-t" className="mt-2 text-[20px] font-extrabold">Implantação concluída!</h3>
          <p className="mt-2 text-[13.5px] text-[#5b5675]">Tudo cadastrado: o robô já tem o que precisa para atender. Você pode voltar à implantação para revisar qualquer parte quando quiser.</p>
          <button type="button" onClick={() => setFesta(false)} className="btn btn-primary btn-md mt-4">Continuar</button>
        </div>
      </div>
    );
  }

  if (pct >= 100 || fechada || veioDaTrilha || ESCONDE(pathname)) return null;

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

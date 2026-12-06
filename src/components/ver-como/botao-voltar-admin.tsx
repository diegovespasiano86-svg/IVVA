"use client";

import { ArrowLeftCircle } from "lucide-react";
import { useState } from "react";
import { sairDoVerComo } from "@/lib/ver-como";

/** Botão sempre visível no topo enquanto o admin vê a conta de um cliente: volta ao painel admin. */
export default function BotaoVoltarAdmin() {
  const [saindo, setSaindo] = useState(false);
  return (
    <button
      type="button"
      disabled={saindo}
      onClick={() => {
        setSaindo(true);
        void sairDoVerComo();
      }}
      title="Sair da conta do cliente e voltar ao seu painel de administrador"
      className="mr-1 flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 text-[12.5px] font-extrabold text-[#4b3fb0] hover:bg-white/90 disabled:opacity-60"
    >
      <ArrowLeftCircle size={15} aria-hidden="true" />
      <span>{saindo ? "Voltando…" : "Voltar ao painel admin"}</span>
    </button>
  );
}

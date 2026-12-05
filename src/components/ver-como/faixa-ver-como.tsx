"use client";

import { Eye, LogOut } from "lucide-react";
import { useState } from "react";
import { sairDoVerComo } from "@/lib/ver-como";

/** Faixa fixa no topo enquanto o admin vê a conta de um cliente. */
export default function FaixaVerComo({ negocio }: { negocio: string }) {
  const [saindo, setSaindo] = useState(false);
  return (
    <div role="status" className="sticky top-0 z-[75] mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[linear-gradient(90deg,#6d5be0,#2fbf9f)] px-4 py-2.5 text-[13px] font-semibold text-white shadow-lg">
      <span className="flex items-center gap-2">
        <Eye size={16} aria-hidden="true" />
        Você está vendo a conta de <strong className="font-extrabold">{negocio}</strong> como o cliente vê. Somente leitura: nada do que você fizer aqui é salvo.
      </span>
      <button type="button" disabled={saindo} onClick={() => { setSaindo(true); void sairDoVerComo(); }} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[12.5px] font-bold text-[#4b3fb0] hover:bg-white/90 disabled:opacity-60">
        <LogOut size={14} aria-hidden="true" /> {saindo ? "Saindo…" : "Sair e voltar ao admin"}
      </button>
    </div>
  );
}

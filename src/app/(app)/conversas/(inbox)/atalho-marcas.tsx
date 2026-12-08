"use client";

import { useEffect, useRef, useState } from "react";

/** Botão do topo da conversa que abre o quadro de etiquetas e listas. Fica aberto enquanto se marca. */
export default function AtalhoMarcas({ botao, children }: { botao: React.ReactNode; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  return (
    <div ref={ref} className="relative">
      <button type="button" className="wa-icone" aria-label="Etiquetas e listas" title="Etiquetas e listas" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
        {botao}
      </button>
      {aberto && (
        <div className="absolute right-0 top-full z-40 mt-1 max-h-[60vh] w-[min(86vw,300px)] overflow-y-auto rounded-2xl border border-border bg-surface p-4 text-ink shadow-[0_24px_48px_-16px_rgba(20,18,27,0.35)]">
          {children}
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

/** Menu suspenso no estilo do WhatsApp: fecha ao clicar fora, ao escolher uma opção ou com Esc. */
export default function Menu({
  rotulo,
  botao,
  className = "wa-icone",
  alinhar = "fim",
  children,
}: {
  rotulo: string;
  botao: React.ReactNode;
  className?: string;
  alinhar?: "inicio" | "fim";
  children: React.ReactNode;
}) {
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
      <button
        type="button"
        className={className}
        aria-label={rotulo}
        title={rotulo}
        aria-expanded={aberto}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setAberto((a) => !a);
        }}
      >
        {botao}
      </button>
      {aberto && (
        // O fechamento espera o clique terminar para não cancelar o envio de formulários do menu.
        <div className={`wa-menu top-full mt-1 ${alinhar === "fim" ? "right-0" : "left-0"}`} onClick={() => setTimeout(() => setAberto(false), 0)}>
          {children}
        </div>
      )}
    </div>
  );
}

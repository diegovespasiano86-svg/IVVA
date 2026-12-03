"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import Portal from "@/components/portal";

/** Botão que abre uma janela com o conteúdo recebido (pode vir pronto do servidor). */
export default function Janela({ botao, titulo, children, className = "btn btn-secondary btn-sm" }: {
  botao: React.ReactNode;
  titulo: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [aberta, setAberta] = useState(false);

  useEffect(() => {
    if (!aberta) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberta(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberta]);

  return (
    <>
      <button type="button" className={className} onClick={() => setAberta(true)}>{botao}</button>
      {aberta && (
        <Portal>
          <div className="fixed inset-0 z-[70] flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label={titulo}>
            <button type="button" aria-label="Fechar" className="absolute inset-0 bg-ink-deep/60" onClick={() => setAberta(false)} />
            <div className="relative max-h-[90dvh] w-full max-w-[480px] overflow-y-auto rounded-2xl bg-surface p-5 text-ink shadow-[0_24px_64px_-12px_rgba(20,18,27,0.5)]">
              <div className="mb-3 flex items-start justify-between gap-3">
                <h2 className="text-[17px] font-extrabold leading-tight">{titulo}</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAberta(false)} aria-label="Fechar" autoFocus><X size={15} /></button>
              </div>
              {children}
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}

/** Balões de conversa para mostrar como a mensagem chega. */
export function Conversa({ falas }: { falas: { quem: string; texto: string; nossa?: boolean }[] }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface-soft p-3">
      {falas.map((f, i) => (
        <div key={i} className={`max-w-[85%] rounded-xl px-3 py-2 text-[13px] leading-snug ${f.nossa ? "self-start bg-surface shadow-sm" : "self-end bg-[#d9f7cb] text-[#17240f]"}`}>
          <p>{f.texto}</p>
          <p className="mt-0.5 text-[10.5px] opacity-60">{f.quem}</p>
        </div>
      ))}
    </div>
  );
}

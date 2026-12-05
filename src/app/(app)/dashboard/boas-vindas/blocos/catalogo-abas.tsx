"use client";

import { useState } from "react";

const ABAS = [
  ["cadastrar", "📷 Cadastrar com foto"],
  ["planilha", "📄 Importar planilha"],
  ["colar", "📋 Colar a lista para a Ivva"],
] as const;

/** Três jeitos de montar o catálogo, sem sair da implantação. Cada aba é o componente da tela de origem. */
export default function CatalogoAbas({ cadastrar, planilha, colar }: { cadastrar: React.ReactNode; planilha: React.ReactNode; colar: React.ReactNode }) {
  const [aba, setAba] = useState<(typeof ABAS)[number][0]>("cadastrar");
  return (
    <div>
      <p className="mb-3 text-[12.5px] text-ink-soft">Três jeitos de começar. Use o que for mais rápido para você: dá para misturar.</p>
      <div className="mb-3 flex flex-wrap gap-2" role="tablist">
        {ABAS.map(([k, t]) => (
          <button key={k} type="button" role="tab" className="tab" aria-selected={aba === k} onClick={() => setAba(k)}>
            {t}
          </button>
        ))}
      </div>
      {/* As três ficam montadas: trocar de aba não apaga o que foi digitado. */}
      <div hidden={aba !== "cadastrar"}>{cadastrar}</div>
      <div hidden={aba !== "planilha"}>{planilha}</div>
      <div hidden={aba !== "colar"}>{colar}</div>
    </div>
  );
}

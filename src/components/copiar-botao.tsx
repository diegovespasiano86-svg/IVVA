"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export default function CopiarBotao({ texto, rotulo = "Copiar mensagem", className = "btn btn-secondary btn-sm" }: { texto: string; rotulo?: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        navigator.clipboard.writeText(texto).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        })
      }
    >
      {ok ? <Check size={13} /> : <Copy size={13} />} {ok ? "Copiado" : rotulo}
    </button>
  );
}

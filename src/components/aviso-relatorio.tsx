"use client";

import { useEffect, useState } from "react";
import { FileText, X } from "lucide-react";
import Alert from "@/components/alert";

/** Aviso de um relatório da ivva para o negócio: abre o PDF em outra aba e some depois que a pessoa vê ou dispensa. */
export default function AvisoRelatorio({ id, texto }: { id: string; texto: string }) {
  const chave = `rel_${id}`;
  // começa escondido para não piscar antes de ler o cookie
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    setVisivel(!document.cookie.split("; ").some((c) => c === `${chave}=1`));
  }, [chave]);

  if (!visivel) return null;

  const marcarVisto = () => {
    document.cookie = `${chave}=1; max-age=31536000; path=/; samesite=lax`;
    setVisivel(false);
  };

  return (
    <Alert
      tone="info"
      icon={FileText}
      pulse
      actionNode={
        <span className="flex shrink-0 items-center gap-2">
          <a href="/api/relatorio-ia" target="_blank" rel="noopener" onClick={marcarVisto} className="btn btn-secondary btn-sm">
            Abrir relatório
          </a>
          <button type="button" onClick={marcarVisto} aria-label="Dispensar aviso" className="btn btn-ghost btn-sm">
            <X size={14} />
          </button>
        </span>
      }
    >
      {texto}
    </Alert>
  );
}

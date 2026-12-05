"use client";

import { Eye } from "lucide-react";
import { useState } from "react";
import { entrarComoCliente } from "@/lib/ver-como";

/** Botão do painel admin: abre a conta do cliente em modo somente leitura. */
export default function BotaoVerComo({ tenant, nome, compacto = false }: { tenant: string; nome: string; compacto?: boolean }) {
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState("");
  async function abrir() {
    if (abrindo) return;
    setAbrindo(true);
    setErro("");
    const falha = await entrarComoCliente(tenant);
    if (falha) {
      setErro(falha);
      setAbrindo(false);
    }
  }
  return (
    <span className="inline-flex flex-col items-start">
      <button type="button" onClick={() => void abrir()} disabled={abrindo} title={`Ver a conta de ${nome} como o cliente vê, sem poder alterar nada`} className={`${compacto ? "btn btn-secondary btn-sm" : "btn btn-secondary btn-md"} disabled:opacity-60`}>
        <Eye size={compacto ? 14 : 16} aria-hidden="true" /> {abrindo ? "Abrindo…" : "Ver como cliente"}
      </button>
      {erro && <span role="alert" className="mt-1 text-[11.5px] font-semibold text-coral">{erro}</span>}
    </span>
  );
}

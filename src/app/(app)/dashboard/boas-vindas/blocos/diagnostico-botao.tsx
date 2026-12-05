"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import DiagnosticoObrigatorio from "@/components/diagnostico-obrigatorio";
import type { Respostas } from "@/lib/diagnostico";

/** Abre o mesmo diagnóstico do primeiro acesso, de dentro da implantação, com "Fechar" (só enquanto não foi enviado). */
export default function DiagnosticoBotao({
  nome,
  negocio,
  respostas,
  etapa,
}: {
  nome: string;
  negocio: string;
  respostas: Respostas;
  etapa: number;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="btn btn-primary btn-md">
        Abrir diagnóstico →
      </button>
      {aberto && (
        <DiagnosticoObrigatorio
          nome={nome}
          negocio={negocio}
          respostasIniciais={respostas}
          etapaInicial={etapa}
          fechar={() => {
            setAberto(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

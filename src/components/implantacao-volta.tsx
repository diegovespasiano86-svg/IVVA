"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Rocket } from "lucide-react";
import { linkBloco } from "@/lib/implantacao-link";

const PARTES: Record<string, [number, string]> = {
  tipo: [1, "O que o seu negócio faz"],
  diag: [2, "Diagnóstico do negócio"],
  horario: [2, "Endereço e horário"],
  catalogo: [3, "Catálogo"],
  equipe: [3, "Quem atende"],
  vendas: [3, "Como você vende"],
  persona: [4, "Personalidade"],
  regras: [4, "Regras do robô"],
  base: [4, "Base de conhecimento"],
  testar: [5, "Testar como cliente"],
  avisos: [5, "Equipe e avisos no celular"],
  whats: [5, "Conectar e ligar"],
};

/** Faixa no topo das telas completas quando a pessoa veio de uma parte da implantação (?de=parte). */
export default function ImplantacaoVolta() {
  const de = useSearchParams().get("de");
  const parte = de ? PARTES[de] : undefined;
  if (!de || !parte) return null;
  return (
    <div className="ip-volta" role="note">
      <Rocket size={15} strokeWidth={2.2} aria-hidden="true" />
      <span>
        Você veio da implantação · <b>Etapa {parte[0]} · {parte[1]}</b>. Ajuste o que quiser: tudo é salvo no mesmo lugar.
      </span>
      <Link href={linkBloco(de)} className="btn btn-primary btn-sm">← Voltar para a implantação</Link>
    </div>
  );
}

"use client";

import { usePathname } from "next/navigation";
import Alert from "@/components/alert";

/** Caixa de atendimento = lista ou conversa aberta. Monitor e Desempenho não contam: ali ninguém responde. */
export function naCaixaDeAtendimento(pathname: string) {
  return pathname === "/conversas" || /^\/conversas\/[0-9a-f-]{36}$/i.test(pathname);
}

/** Aviso de clientes esperando uma pessoa: aparece em todo o app e some dentro da caixa de atendimento. */
export default function AvisoAtendimento({ quantos }: { quantos: number }) {
  const pathname = usePathname();
  if (quantos <= 0 || naCaixaDeAtendimento(pathname)) return null;
  return (
    <Alert tone="danger" pulse action={{ href: "/conversas", label: "Atender agora" }}>
      {quantos === 1
        ? "1 cliente está aguardando atendimento humano agora."
        : `${quantos} clientes estão aguardando atendimento humano agora.`}
    </Alert>
  );
}

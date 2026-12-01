"use client";

import { usePathname } from "next/navigation";
import { ClipboardList } from "lucide-react";
import Alert from "@/components/alert";

/** Pedidos esperando a aprovação da equipe: aparece em todo o app e some dentro da própria fila de pedidos. */
export default function AvisoPedidos({ quantos }: { quantos: number }) {
  const pathname = usePathname();
  if (quantos <= 0 || pathname === "/pedidos") return null;
  return (
    <Alert tone="danger" icon={ClipboardList} pulse action={{ href: "/pedidos", label: "Ver pedidos" }}>
      {quantos === 1 ? "1 pedido está esperando a sua aprovação." : `${quantos} pedidos estão esperando a sua aprovação.`}
    </Alert>
  );
}

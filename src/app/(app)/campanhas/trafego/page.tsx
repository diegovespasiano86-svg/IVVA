import { redirect } from "next/navigation";
import { Target } from "lucide-react";
import Guia from "@/components/guia";
import PageHeader from "@/components/page-header";
import { sessaoDono } from "@/lib/dono";
import PainelTrafego from "./painel";

export const metadata = { title: "Tráfego pago" };

export default async function TrafegoPage() {
  if (!(await sessaoDono())) redirect("/campanhas");
  return (
    <div>
      <PageHeader icon={Target} title="Tráfego pago" subtitle="Anúncios: o que preparar, como medir e quando vale a pena." />
      <Guia
        id="trafego"
        titulo="Como configurar, passo a passo"
        texto="Siga os quatro passos na ordem. Antes de decidir investir, toque em “Ver como vai ficar” e “Faz sentido para mim?”."
        atalhos={[{ href: "/crm", label: "Ver de onde vêm os clientes" }, { href: "/relatorios", label: "Relatórios" }]}
      />
      <PainelTrafego />
    </div>
  );
}

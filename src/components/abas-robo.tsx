import Link from "next/link";
import { Bot } from "lucide-react";
import PageHeader from "@/components/page-header";

const ABAS = [
  { href: "/base-conhecimento", rotulo: "Ensinar", sobre: "Tudo o que o robô sabe sobre o seu negócio." },
  { href: "/midias", rotulo: "Fotos e vídeos", sobre: "O que o robô mostra no WhatsApp, e quando." },
  { href: "/robo", rotulo: "Jeito de atender", sobre: "Como ele se apresenta e conversa com seus clientes." },
  { href: "/robo/automacoes", rotulo: "Automações", sobre: "O que ele faz sozinho: vendas, pós-atendimento e comandos." },
  { href: "/robo/simulador", rotulo: "Testar", sobre: "Converse como se fosse o cliente. Nada é enviado de verdade." },
] as const;

export type AbaRobo = (typeof ABAS)[number]["href"];

/** Cabeçalho comum da área "Meu robô": cada aba continua sendo a sua própria tela. */
export default function AbasRobo({ ativa }: { ativa: AbaRobo }) {
  const atual = ABAS.find((a) => a.href === ativa)!;
  return (
    <>
      <PageHeader icon={Bot} title="Meu robô" subtitle={atual.sobre} />
      <nav aria-label="Áreas do robô" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {ABAS.map((a) => (
          <Link key={a.href} href={a.href} className="tab shrink-0 whitespace-nowrap" aria-selected={a.href === ativa} aria-current={a.href === ativa ? "page" : undefined}>
            {a.rotulo}
          </Link>
        ))}
      </nav>
    </>
  );
}

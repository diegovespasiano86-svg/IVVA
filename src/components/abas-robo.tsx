import Link from "next/link";
import { Bot, FlaskConical, GraduationCap, Images, MessageCircle, ShoppingBag, SlidersHorizontal, Zap } from "lucide-react";
import PageHeader from "@/components/page-header";

const ABAS = [
  { href: "/base-conhecimento", rotulo: "Base de conhecimento", icone: GraduationCap, sobre: "Tudo o que o robô sabe sobre o seu negócio." },
  { href: "/midias", rotulo: "Fotos e vídeos", icone: Images, sobre: "O que o robô mostra no WhatsApp, e quando." },
  { href: "/robo", rotulo: "Jeito de atender", icone: MessageCircle, sobre: "Como ele se apresenta e conversa com seus clientes." },
  { href: "/robo/regras", rotulo: "Regras do robô", icone: SlidersHorizontal, sobre: "Quando atende, chama você, pergunta, vende, resgata e encerra." },
  { href: "/robo/vendas", rotulo: "Vendas e pedidos", icone: ShoppingBag, sobre: "Pedidos, orçamentos, pagamento e aprovação da sua equipe." },
  { href: "/robo/automacoes", rotulo: "Automações", icone: Zap, sobre: "O que ele faz sozinho: vendas, pós-atendimento e comandos." },
  { href: "/robo/simulador", rotulo: "Testar", icone: FlaskConical, sobre: "Converse como se fosse o cliente. Nada é enviado de verdade." },
] as const;

export type AbaRobo = (typeof ABAS)[number]["href"];

/** Cabeçalho comum da área "Meu robô": cada aba continua sendo a sua própria tela. */
export default function AbasRobo({ ativa }: { ativa: AbaRobo }) {
  const atual = ABAS.find((a) => a.href === ativa)!;
  return (
    <>
      <PageHeader icon={Bot} title="Meu robô" subtitle={atual.sobre} />
      <nav aria-label="Áreas do robô" className="card mb-4 flex w-fit max-w-full flex-wrap gap-1 p-1.5">
        {ABAS.map((a) => (
          <Link key={a.href} href={a.href} className={`tab group flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] transition-all duration-300 hover:bg-purple/10 ${a.href === ativa ? "bg-purple/15 !text-purple" : ""}`} aria-selected={a.href === ativa} aria-current={a.href === ativa ? "page" : undefined}>
            <a.icone size={15} aria-hidden="true" className="transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-125 motion-reduce:transform-none" />
            {a.rotulo}
          </Link>
        ))}
      </nav>
    </>
  );
}

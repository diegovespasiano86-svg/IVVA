import Link from "next/link";

export type SubAba = { href: string; rotulo: string };

/** Abas de uma área com mais de uma tela (mesmo visual das abas de Meu robô): a tela atual fica marcada. */
export default function SubAbas({ rotulo, abas, ativa }: { rotulo: string; abas: SubAba[]; ativa: string }) {
  return (
    <nav aria-label={rotulo} className="card mb-4 flex w-fit max-w-full flex-wrap gap-1 p-1.5">
      {abas.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          className={`tab flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] transition-all duration-300 hover:bg-purple/10 ${a.href === ativa ? "bg-purple/15 !text-purple" : ""}`}
          aria-selected={a.href === ativa}
          aria-current={a.href === ativa ? "page" : undefined}
        >
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}

export const ABAS_AUTOMACOES: SubAba[] = [
  { href: "/campanhas/automacoes", rotulo: "Modelos prontos" },
  { href: "/robo/automacoes", rotulo: "Ligar e ajustar" },
  { href: "/campanhas/cadencias", rotulo: "Sequências" },
];

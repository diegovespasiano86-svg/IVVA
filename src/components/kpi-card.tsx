import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import CountUp from "@/components/count-up";
import { Sparkline } from "@/components/sparkline";

/** Indicador padrão (filete degradê da marca, elevação ao pairar, números alinhados). */
export default function KpiCard({
  label,
  value,
  numero,
  kind = "int",
  icon: Icon,
  accent,
  hint,
  spark,
  href,
  acao,
}: {
  label: string;
  /** texto já formatado (use quando não for um número simples) */
  value?: string;
  /** número que sobe animado até o valor */
  numero?: number;
  kind?: "int" | "brl";
  icon?: LucideIcon;
  accent?: boolean;
  hint?: string;
  /** série curta (ex.: últimos 7–14 dias) para o minigráfico de tendência na base do cartão */
  spark?: number[];
  /** atalho: o cartão inteiro leva para esta tela */
  href?: string;
  /** texto do atalho, ex.: "Abrir CRM" */
  acao?: string;
}) {
  const temSpark = !!spark && spark.length > 1;
  return (
    <div className={`card card-lift relative overflow-hidden px-4 py-3 ${accent ? "border-purple/35" : ""}`}>
      <span className="kpi-strip absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#2fbf9f] via-[#8b7fe8] to-[#ff6b5b] opacity-60" />
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">{label}</p>
        {Icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#ece9fc] text-purple">
            <Icon size={15} />
          </span>
        )}
      </div>
      <p className={`font-display text-[clamp(18px,5vw,25px)] font-extrabold leading-none tabular-nums whitespace-nowrap ${accent ? "text-purple" : ""}`}>
        {numero !== undefined ? <CountUp value={numero} kind={kind} /> : value}
      </p>
      {hint && <p className="mt-1.5 text-[12px] text-ink-soft">{hint}</p>}
      {temSpark && (
        <div className="mt-2 opacity-90">
          <Sparkline valores={spark} altura={28} formato={kind === "brl" ? "brl" : "numero"} rotulo={`Tendência de ${label.toLowerCase()}`} />
        </div>
      )}
      {href && (
        <Link href={href} className="mt-2 block text-[12px] font-bold text-purple after:absolute after:inset-0 hover:underline">
          {acao ?? "Abrir"} →
        </Link>
      )}
    </div>
  );
}

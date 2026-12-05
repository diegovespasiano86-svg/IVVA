import HorarioNegocio from "@/components/horario-negocio";
import { resumoHorario, type HorariosSemana } from "@/lib/horario";

export type { HorariosSemana } from "@/lib/horario";

/** Endereço e horário no Calendário: o mesmo cadastro da implantação (o único lugar do horário). */
export default function HorarioAgendaCard({
  horarios,
  salvo,
  endereco,
  cidade,
  enderecoNaBase,
}: {
  horarios: HorariosSemana;
  salvo: boolean;
  endereco: string;
  cidade: string;
  enderecoNaBase: boolean;
}) {
  return (
    <details className="card group mb-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 text-[13.5px] font-extrabold">
          Endereço e horário <span className="font-normal text-ink-soft">· {salvo ? resumoHorario(horarios) : "ainda não salvo"}</span>
        </span>
        <span className="shrink-0 text-[12.5px] font-semibold text-ink-soft">
          <span className="group-open:hidden">Ajustar</span>
          <span className="hidden group-open:inline">Fechar</span>
        </span>
      </summary>
      <div className="border-t border-border px-4 py-4">
        <HorarioNegocio inicial={horarios} salvo={salvo} endereco={endereco} cidade={cidade} enderecoNaBase={enderecoNaBase} />
      </div>
    </details>
  );
}

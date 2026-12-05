// Horário de funcionamento do negócio: o único lugar do horário (tenants.horarios_semana).
// Dia a dia, 1 = segunda ... 7 = domingo. Agenda, robô e Ivva leem daqui.

export type HorariosSemana = Record<string, { abre: string; fecha: string }>;

export const DIAS_SEMANA = [
  [1, "Segunda"],
  [2, "Terça"],
  [3, "Quarta"],
  [4, "Quinta"],
  [5, "Sexta"],
  [6, "Sábado"],
  [7, "Domingo"],
] as const;

/** De meia em meia hora, mais 23:59 para quem fecha à meia-noite. */
export const HORAS: string[] = [...Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, "0")}:${i % 2 ? "30" : "00"}`), "23:59"];

const faixa = (h: { abre: string; fecha: string }) => `${h.abre}–${h.fecha}`;

/** O horário que mais se repete entre os dias abertos (o "das … às …" principal). */
export function horarioPadrao(h: HorariosSemana): { abre: string; fecha: string } {
  const conta = new Map<string, number>();
  for (const [n] of DIAS_SEMANA) {
    const d = h[String(n)];
    if (d) conta.set(faixa(d), (conta.get(faixa(d)) ?? 0) + 1);
  }
  let melhor = "09:00–18:00";
  let vezes = 0;
  for (const [f, v] of conta) if (v > vezes) [melhor, vezes] = [f, v];
  const [abre, fecha] = melhor.split("–");
  return { abre, fecha };
}

/** "Seg a Sex 09:00 às 18:00 · Sáb 09:00 às 13:00" (dias seguidos com o mesmo horário ficam juntos). */
export function resumoHorario(h: HorariosSemana | null | undefined): string {
  if (!h) return "fechado";
  const grupos: { f: string; de: number; ate: number; ini: string; fim: string }[] = [];
  for (const [n, nome] of DIAS_SEMANA) {
    const d = h[String(n)];
    if (!d) continue;
    const u = grupos[grupos.length - 1];
    if (u && u.f === faixa(d) && u.ate === n - 1) {
      u.ate = n;
      u.fim = nome;
    } else grupos.push({ f: faixa(d), de: n, ate: n, ini: nome, fim: nome });
  }
  if (!grupos.length) return "fechado";
  const hora = (f: string) => f.replace("–", " às ");
  if (grupos.length === 1 && grupos[0].de === 1 && grupos[0].ate === 7) return `Todos os dias ${hora(grupos[0].f)}`;
  return grupos
    .map((g) => `${g.ini.slice(0, 3)}${g.ate > g.de ? (g.ate - g.de > 1 ? " a " : " e ") + g.fim.slice(0, 3) : ""} ${hora(g.f)}`)
    .join(" · ");
}

/** O que vale quando o negócio ainda não salvou o horário: os campos antigos, ou seg a sex 9h–18h. */
export function horarioInicial(t: { horarios_semana?: unknown; dias_funcionamento?: number[] | null; horario_abertura?: string | null; horario_fechamento?: string | null } | null): HorariosSemana {
  if (t?.horarios_semana && typeof t.horarios_semana === "object") return t.horarios_semana as HorariosSemana;
  const abre = (t?.horario_abertura ?? "09:00").slice(0, 5);
  const fecha = (t?.horario_fechamento ?? "18:00").slice(0, 5);
  return Object.fromEntries((t?.dias_funcionamento ?? [1, 2, 3, 4, 5]).map((d) => [String(d), { abre, fecha }]));
}

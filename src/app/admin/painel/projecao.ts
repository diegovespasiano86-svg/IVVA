// Previsão do custo no fim do mês: o que já foi gasto mais o ritmo diário medido nos dias que ainda faltam.
import type { Painel } from "./dados";

export function fechamento(p: Painel) {
  const dia = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const hoje = dia(p.gerado_em);
  const noMes = new Date(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0).getDate();
  const inicioMes = `${hoje.slice(0, 8)}01`;
  const medicao = p.consumo_desde ? dia(p.consumo_desde) : hoje;
  // Divide pelos dias realmente medidos neste mês (a medição pode ter começado no meio dele).
  const medidos = Math.max(1, Number(hoje.slice(8)) - Number((medicao > inicioMes ? medicao : inicioMes).slice(8)) + 1);
  const faltam = noMes - Number(hoje.slice(8));
  return { medidos, faltam, previsto: (gasto: number) => gasto + (gasto / medidos) * faltam };
}

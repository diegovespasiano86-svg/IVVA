/** Metas usadas só para destacar atrasos na tela do Supervisor. */
export type RegrasEquipe = { resposta_min: number; pedido_min: number; confirmar_horas: number };

export const PADRAO_EQUIPE: RegrasEquipe = { resposta_min: 5, pedido_min: 15, confirmar_horas: 24 };

export function lerRegrasEquipe(v: unknown): RegrasEquipe {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const num = (k: keyof RegrasEquipe, max: number) => {
    const n = Math.round(Number(o[k]));
    return Number.isFinite(n) && n > 0 && n <= max ? n : PADRAO_EQUIPE[k];
  };
  return { resposta_min: num("resposta_min", 1440), pedido_min: num("pedido_min", 1440), confirmar_horas: num("confirmar_horas", 168) };
}

// Relatórios em PDF que a ivva entrega a um negócio: aparecem num aviso no topo do app
// até a pessoa abrir ou dispensar. O PDF fica em private/relatorios (NÃO em public/, que seria aberto a qualquer um)
// e só é entregue pela rota /api/relatorio-ia, a quem está logado nesse negócio.
export type RelatorioAviso = {
  /** id curto, usado no cookie que lembra que a pessoa já viu */
  id: string;
  arquivo: string;
  texto: string;
  /** a partir desta data o aviso para de aparecer (AAAA-MM-DD) */
  ate: string;
};

export const RELATORIOS_AVISOS: Record<string, RelatorioAviso> = {
  // TOQUE DE MINAS ALIMENTOS
  "b1e6e626-5447-437e-be94-f1de759ef0a2": {
    id: "ia-2026-12",
    arquivo: "toque-de-minas-2026-12.pdf",
    texto: "Preparamos um relatório do uso da IA do seu atendimento, com o consumo em reais e o que já ajustamos por você.",
    ate: "2027-01-31",
  },
};

export function relatorioDoNegocio(tenantId: string | null | undefined): RelatorioAviso | null {
  const r = tenantId ? RELATORIOS_AVISOS[tenantId] : undefined;
  if (!r) return null;
  return new Date().toISOString().slice(0, 10) <= r.ate ? r : null;
}

import type { TipoNegocio } from "@/lib/tipo-negocio";

export const MOTIVOS_OP = { upsell: "Upsell", cross_sell: "Cross-sell", prazo_vencido: "Prazo vencido" } as const;
export type MotivoOp = keyof typeof MOTIVOS_OP;

export function explicacoesOp(tipo: TipoNegocio): { id: MotivoOp; nome: string; texto: string; exemplo: string }[] {
  const por = (p: string, s: string, a: string) => (tipo === "produtos" ? p : tipo === "servicos" ? s : a);
  return [
    { id: "upsell", nome: "Upsell", texto: "Oferecer uma versão maior ou melhor do que a pessoa já compra.", exemplo: por("Compra o pacote pequeno: oferecer o maior com preço melhor.", "Fez o serviço simples: oferecer o completo.", "Pede para 30 pessoas: oferecer o para 50.") },
    { id: "cross_sell", nome: "Cross-sell", texto: "Oferecer um item que combina com o que a pessoa já compra.", exemplo: por("Compra um item: oferecer o que costuma ir junto.", "Fez um procedimento: oferecer o complementar.", "Compra um produto: oferecer o serviço ligado a ele.") },
    { id: "prazo_vencido", nome: "Prazo vencido", texto: "Chamar quem já deveria ter comprado ou voltado.", exemplo: por("Repunha a cada 15 dias e está há 30 sem pedir.", "Voltava todo mês e está há 3 sem marcar.", "Comprava com frequência e parou.") },
  ];
}

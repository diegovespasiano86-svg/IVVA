import { TONS_QUEBRA_GELO, UF, type TomQuebraGelo } from "@/lib/quebra-gelo";

/**
 * Conversa de exemplo do quebra-gelo, só para o dono enxergar o que está escolhendo em Regras do robô.
 * É ilustrativa e neutra (não depende do tipo de negócio): a resposta real é escrita pela IA na hora.
 */
export type Mensagem = { de: "cliente" | "robo"; texto: string };

const CONVITE: Record<TomQuebraGelo, string> = {
  caloroso: "Me conta, em que posso te ajudar hoje? 😊",
  animado: "Bora lá: o que você está precisando? 🚀",
  discreto: "Em que posso ajudar?",
  formal: "Em que posso lhe ser útil?",
  humorado: "Agora, missão do dia: o que você precisa? 😄",
};
const REACAO: Record<TomQuebraGelo, { curta: string; dia: string }> = {
  caloroso: { curta: "Dá para sentir o carinho que você tem pelo lugar! 💛", dia: "E o dia, está corrido por aí?" },
  animado: { curta: "Que máximo! 🙌", dia: "Tomara que o seu dia esteja sendo tão bom quanto o lugar!" },
  discreto: { curta: "Que bom saber.", dia: "Espero que o seu dia esteja tranquilo." },
  formal: { curta: "Fico feliz em saber.", dia: "Espero que o seu dia esteja transcorrendo bem." },
  humorado: { curta: "Ponto para você, então! 😄", dia: "Espero que o dia esteja sendo gentil." },
};
const SEGUNDA: Record<TomQuebraGelo, string> = {
  caloroso: "Imagino! Mas já que você está por aqui,",
  animado: "Segue o jogo, então! 😄",
  discreto: "Entendo.",
  formal: "Compreendo.",
  humorado: "Dia corrido é sinal de dia produtivo! 😄",
};

export function conversaExemplo(o: { nome: string; negocio: string; ativo: boolean; mensagens: 1 | 2 | 3; tom: TomQuebraGelo; uf: string }): Mensagem[] {
  const nome = o.nome.trim() || "a Ivva";
  const negocio = o.negocio.trim() || "sua empresa";
  const abertura = `Oi! Sou ${nome}, da ${negocio}.`;
  const out: Mensagem[] = [];
  if (!o.ativo) {
    out.push({ de: "robo", texto: `${abertura} Em que posso ajudar?` });
  } else {
    const lugar = UF[o.uf] ?? UF.MG;
    const exemplo = TONS_QUEBRA_GELO.find((t) => t.id === o.tom)?.exemplo ?? "";
    out.push({ de: "robo", texto: `${abertura} Pelo seu DDD, parece que você é de ${lugar.nome}, ${lugar.inspiracao}. ${exemplo}${o.mensagens === 1 ? ` ${CONVITE[o.tom]}` : ""}` });
    if (o.mensagens >= 2) {
      out.push({ de: "cliente", texto: "É sim, adoro aqui!" });
      out.push({ de: "robo", texto: o.mensagens === 2 ? `${REACAO[o.tom].curta} ${CONVITE[o.tom]}` : `${REACAO[o.tom].curta} ${REACAO[o.tom].dia}` });
    }
    if (o.mensagens === 3) {
      out.push({ de: "cliente", texto: "Está corrido, mas está tudo bem" });
      out.push({ de: "robo", texto: `${SEGUNDA[o.tom]} ${CONVITE[o.tom]}` });
    }
  }
  out.push({ de: "cliente", texto: "Queria saber mais" });
  out.push({ de: "robo", texto: "Claro! Me conta o que você precisa que eu já te ajudo. 🙂" });
  return out;
}

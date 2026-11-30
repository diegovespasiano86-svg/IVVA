/** Usado no envio e no exemplo da tela, para o dono ver exatamente o que sai. */
export function textoResgate(toque: 1 | 2, nome: string, proposta: string | null, textoDono: string | null) {
  const oi = nome ? `Oi, ${nome}!` : "Oi!";
  if (toque === 1) {
    if (textoDono?.trim()) return textoDono.trim().replace(/\{nome\}/g, nome).replace(/ ([,!?.])/g, "$1");
    return proposta ? `${oi} Ainda dá tempo de garantir ${proposta}. Confirmo para você?` : `${oi} Ficou alguma dúvida? Posso ajudar por aqui 🙂`;
  }
  return `${oi} Só passando mais uma vez: ainda posso ajudar com ${proposta ?? "o que conversamos"}? Se não for o momento, sem problema 🙂`;
}

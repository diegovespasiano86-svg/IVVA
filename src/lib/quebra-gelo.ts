/**
 * Quebra-gelo do robô: um jeito humano de começar a conversa, comentando com carinho o lugar da pessoa.
 * O lugar é sempre um PALPITE (pelo DDD no WhatsApp, pelo IP no site) e só no nível do estado, que erra menos que a cidade.
 * As frases abaixo são escritas à mão: o robô só se inspira nelas e nunca inventa fato sobre o lugar.
 */

export type TomQuebraGelo = "caloroso" | "animado" | "discreto" | "formal" | "humorado";
export type QuebraGelo = { ativo?: boolean; mensagens?: number; tom?: TomQuebraGelo };

/** Os jeitos de quebrar o gelo que o dono escolhe. `texto` é o que o robô recebe; `exemplo` é o que o dono lê. */
export const TONS_QUEBRA_GELO: { id: TomQuebraGelo; nome: string; texto: string; exemplo: string }[] = [
  { id: "caloroso", nome: "Caloroso", texto: "caloroso e acolhedor, como quem recebe alguém em casa", exemplo: "Que lugar querido! Deve ser ótimo morar por aí, né? 😊" },
  { id: "animado", nome: "Animado", texto: "animado e leve, com energia positiva e emoji moderado", exemplo: "Amo! 😄 Moram bem aí, hein?" },
  { id: "discreto", nome: "Discreto", texto: "calmo e discreto, poucas palavras e sem exageros", exemplo: "Deve ser bom morar por aí." },
  { id: "formal", nome: "Formal", texto: "educado e elegante, sem gírias, diminutivos nem emojis", exemplo: "Deve ser um prazer residir por aí." },
  { id: "humorado", nome: "Bem-humorado", texto: "bem-humorado e simpático, com uma pitada de brincadeira (nunca à custa de ninguém)", exemplo: "Aposto que morar aí é bom demais, confessa! 😄" },
];

/** Sem nada salvo, o quebra-gelo vem desligado: cada negócio escolhe se quer. */
export function lerQuebraGelo(v: QuebraGelo | null | undefined): { ativo: boolean; mensagens: 1 | 2 | 3; tom: TomQuebraGelo } {
  const n = Math.round(Number(v?.mensagens));
  const tom = TONS_QUEBRA_GELO.some((t) => t.id === v?.tom) ? (v!.tom as TomQuebraGelo) : "caloroso";
  return { ativo: v?.ativo === true, mensagens: n === 2 ? 2 : n === 3 ? 3 : 1, tom };
}

export type Lugar = { nome: string; inspiracao: string };

export const UF: Record<string, Lugar> = {
  AC: { nome: "Acre", inspiracao: "bem no coração da Amazônia, com uma natureza incrível" },
  AL: { nome: "Alagoas", inspiracao: "terra de praias lindas, com águas cristalinas" },
  AP: { nome: "Amapá", inspiracao: "bem na linha do Equador, um lugar único" },
  AM: { nome: "Amazonas", inspiracao: "casa da maior floresta do mundo" },
  BA: { nome: "Bahia", inspiracao: "terra da alegria, da música e de uma comida maravilhosa" },
  CE: { nome: "Ceará", inspiracao: "de praias lindas e gente muito acolhedora" },
  DF: { nome: "Brasília", inspiracao: "a capital do país, com uma arquitetura única" },
  ES: { nome: "Espírito Santo", inspiracao: "de praias lindas e da famosa moqueca capixaba" },
  GO: { nome: "Goiás", inspiracao: "de boa música, boa comida e gente hospitaleira" },
  MA: { nome: "Maranhão", inspiracao: "dos Lençóis Maranhenses e de uma cultura riquíssima" },
  MT: { nome: "Mato Grosso", inspiracao: "do Pantanal e de muita natureza" },
  MS: { nome: "Mato Grosso do Sul", inspiracao: "de Bonito, do Pantanal e de paisagens lindas" },
  MG: { nome: "Minas Gerais", inspiracao: "terra do pão de queijo e da hospitalidade mineira" },
  PA: { nome: "Pará", inspiracao: "de uma culinária incrível e da força da Amazônia" },
  PB: { nome: "Paraíba", inspiracao: "onde o sol nasce primeiro nas Américas" },
  PR: { nome: "Paraná", inspiracao: "de Curitiba e das Cataratas do Iguaçu" },
  PE: { nome: "Pernambuco", inspiracao: "do frevo, do Recife e de Olinda" },
  PI: { nome: "Piauí", inspiracao: "da Serra da Capivara e de gente acolhedora" },
  RJ: { nome: "Rio de Janeiro", inspiracao: "de paisagens de tirar o fôlego, do mar à serra" },
  RN: { nome: "Rio Grande do Norte", inspiracao: "de dunas e praias lindas, como Natal e Pipa" },
  RS: { nome: "Rio Grande do Sul", inspiracao: "do churrasco, do chimarrão e de muita tradição" },
  RO: { nome: "Rondônia", inspiracao: "com a natureza da Amazônia e o Rio Madeira" },
  RR: { nome: "Roraima", inspiracao: "no extremo norte do país, com paisagens únicas" },
  SC: { nome: "Santa Catarina", inspiracao: "de praias lindas e muita qualidade de vida" },
  SP: { nome: "São Paulo", inspiracao: "um estado cheio de energia e oportunidades" },
  SE: { nome: "Sergipe", inspiracao: "o menor estado do país, mas com praias lindas e muito charme" },
  TO: { nome: "Tocantins", inspiracao: "de rios, cachoeiras e do Jalapão" },
};

// Onde o DDD aponta para uma cidade só, dá para ser mais carinhoso e mais específico.
const POR_DDD: Record<string, Lugar> = {
  "11": { nome: "São Paulo", inspiracao: "uma cidade gigante, que não para e está sempre cheia de oportunidades" },
  "21": { nome: "Rio de Janeiro", inspiracao: "a cidade maravilhosa" },
};

const DDD_UF: Record<string, string> = {};
for (const [uf, ddds] of Object.entries({
  SP: "11 12 13 14 15 16 17 18 19",
  RJ: "21 22 24",
  ES: "27 28",
  MG: "31 32 33 34 35 37 38",
  PR: "41 42 43 44 45 46",
  SC: "47 48 49",
  RS: "51 53 54 55",
  DF: "61",
  GO: "62 64",
  TO: "63",
  MT: "65 66",
  MS: "67",
  AC: "68",
  RO: "69",
  BA: "71 73 74 75 77",
  SE: "79",
  PE: "81 87",
  AL: "82",
  PB: "83",
  RN: "84",
  CE: "85 88",
  PI: "86 89",
  PA: "91 93 94",
  AM: "92 97",
  RR: "95",
  AP: "96",
  MA: "98 99",
})) {
  for (const d of ddds.split(" ")) DDD_UF[d] = uf;
}

/** Número do WhatsApp (só dígitos, com 55 na frente) → lugar. Número de fora do Brasil ou DDD desconhecido = sem lugar. */
export function lugarPeloNumero(waId: string | null | undefined): Lugar | null {
  const d = String(waId ?? "").replace(/\D/g, "");
  if (!d.startsWith("55") || d.length < 12) return null;
  const ddd = d.slice(2, 4);
  return POR_DDD[ddd] ?? (DDD_UF[ddd] ? UF[DDD_UF[ddd]] : null);
}

/** Sigla do estado (como o Vercel manda no cabeçalho de região do IP) → lugar. Só vale se o país for o Brasil. */
export function lugarPeloIp(pais: string | null | undefined, regiao: string | null | undefined): Lugar | null {
  if ((pais ?? "").toUpperCase() !== "BR") return null;
  return UF[(regiao ?? "").toUpperCase()] ?? null;
}

/**
 * Trecho do prompt do robô. `respostasDadas` = quantas respostas o robô já deu nesta visita.
 * Devolve "" quando o quebra-gelo já cumpriu o que o dono escolheu.
 */
export function trechoQuebraGelo(opts: { cfg: { ativo: boolean; mensagens: number; tom?: TomQuebraGelo }; lugar: Lugar | null; respostasDadas: number; assistente: string }): string {
  const { cfg, lugar, respostasDadas } = opts;
  if (!cfg.ativo || respostasDadas >= cfg.mensagens) return "";
  const n = cfg.mensagens;
  const tomTxt = TONS_QUEBRA_GELO.find((t) => t.id === cfg.tom)?.texto;
  const passo = respostasDadas + 1;
  const abertura = respostasDadas > 0
    ? `Você já comentou o lugar da pessoa: não comente de novo.`
    : lugar
    ? `Na sua resposta de quebra-gelo, cumprimente e comente o lugar da pessoa com carinho, SEMPRE como um palpite leve, nunca como certeza (ex.: "pelo seu DDD, parece que você é de ${lugar.nome}"; no site, "pela sua região"). Inspiração, para você escrever com as SUAS palavras e no seu tom: ${lugar.nome}, ${lugar.inspiracao}. Use só essa inspiração: não invente mais nada sobre o lugar. Termine com uma pergunta leve que convide a pessoa a falar (ex.: "deve ser ótimo morar por aí, né?"). Se ela disser que não mora lá, acolha com simpatia e siga.`
    : `Você não sabe de onde a pessoa fala, então não comente lugar. Cumprimente com calor humano e faça uma pergunta leve e simpática (como está o dia dela, por exemplo), sem inventar nada.`;
  const continuidade =
    n > 1 ? ` Essa é a resposta ${passo} de ${n} de quebra-gelo: reaja de verdade ao que a pessoa respondeu, em tom leve${passo < n ? ", e ainda não entre no assunto do negócio" : ", e agora, com naturalidade, convide a pessoa a contar o que precisa"}.` : ` Depois do comentário, convide a pessoa, com naturalidade, a contar o que precisa.`;
  return (
    `QUEBRA-GELO (conversa humana antes do assunto): o dono quer que você NÃO comece direto.${tomTxt ? ` Jeito do quebra-gelo: ${tomTxt}.` : ""} ${abertura}${continuidade}\n` +
    `Exceções (nestes casos pule o quebra-gelo ou faça só uma frase curta): a pessoa já fez um pedido ou pergunta concreta (responda a isso na mesma mensagem e faça o comentário em uma frase só), está reclamando, tem urgência ou diz que está com pressa. ` +
    `Nunca repita o comentário sobre o lugar. Este trecho vale mais do que a regra de ir direto ao que a pessoa pediu.`
  );
}

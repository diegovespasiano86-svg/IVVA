// Vozes que o dono pode escolher para as respostas em áudio (vozes prontas da OpenAI).
// "nova" e "onyx" são as que já eram usadas: quem não escolher nada continua igual.
export const VOZES = [
  { id: "nova", nome: "Feminina 1", genero: "feminina" },
  { id: "marin", nome: "Feminina 2", genero: "feminina" },
  { id: "onyx", nome: "Masculina 1", genero: "masculina" },
  { id: "cedar", nome: "Masculina 2", genero: "masculina" },
] as const;

export type VozId = (typeof VOZES)[number]["id"];

export function acharVoz(id: unknown) {
  return VOZES.find((v) => v.id === id);
}

/** Voz salva na personalidade; cadastros antigos só têm o gênero. */
export function vozDoNegocio(identidade?: { voz?: string; voz_timbre?: string } | null): VozId {
  return acharVoz(identidade?.voz_timbre)?.id ?? (identidade?.voz === "masculina" ? "onyx" : "nova");
}

export function fraseAmostra(genero: "feminina" | "masculina") {
  return genero === "masculina"
    ? "Olá! Eu sou o seu atendente por inteligência artificial. Como posso ajudar você hoje?"
    : "Olá! Eu sou a sua atendente por inteligência artificial. Como posso ajudar você hoje?";
}

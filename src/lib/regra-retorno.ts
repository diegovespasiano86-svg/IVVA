export type UnidadeRetorno = "minutos" | "horas" | "dias";
export const FATOR: Record<UnidadeRetorno, number> = { minutos: 1, horas: 60, dias: 1440 };

/** 120 -> { n: 2, unidade: "horas" } */
export function emUnidade(minutos: number): { n: number; unidade: UnidadeRetorno } {
  if (minutos % 1440 === 0) return { n: minutos / 1440, unidade: "dias" };
  if (minutos % 60 === 0) return { n: minutos / 60, unidade: "horas" };
  return { n: minutos, unidade: "minutos" };
}

export function duracao(n: number, unidade: UnidadeRetorno) {
  return `${n} ${n === 1 ? unidade.slice(0, -1) : unidade}`;
}

export function fraseRetorno(modo: string | undefined, minutos: number) {
  if (modo !== "tempo") return "O robô só volta quando você clicar em Robô.";
  const { n, unidade } = emUnidade(minutos);
  return `O robô volta se o cliente escrever depois de ${duracao(n, unidade)} sem resposta sua. Se foi o robô que chamou e ninguém respondeu ainda, ele segue tirando dúvidas.`;
}

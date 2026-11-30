/** Respostas que o cliente precisa ler ou copiar saem sempre por texto, mesmo com o áudio ligado. */
export function precisaIrEmTexto(resposta: string, temListaDeHorarios: boolean) {
  if (temListaDeHorarios || resposta.length > 600) return true;
  // link, e-mail ou site
  if (/https?:\/\/|www\.|@[\w-]+\.\w|\b[\w-]+\.(com|app|net)(\.br)?\b/i.test(resposta)) return true;
  // Pix, código de pagamento ou sequência longa de números
  if (/\bpix\b|copia e cola|\d{8,}/i.test(resposta)) return true;
  // três ou mais horários na mesma resposta
  return (resposta.match(/\b\d{1,2}(:\d{2}|h(\d{2})?)(?!\w)/gi)?.length ?? 0) >= 3;
}

/** Link para abrir um bloco da implantação (ivva Implantação), de qualquer tela. */
/** Abre uma tela completa lembrando de qual parte da implantação a pessoa veio (mostra a faixa "Voltar"). */
export const linkTela = (href: string, k: string) => `${href}${href.includes("?") ? "&" : "?"}de=${k}`;
export const linkBloco = (k: string) => `/dashboard/boas-vindas?bloco=${k}#bloco-${k}`;

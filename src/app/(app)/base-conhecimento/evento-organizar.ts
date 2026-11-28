// Um texto longo colado em qualquer campo da tela vai para a caixa "Organizar com a Ivva".
export const EVENTO_ORGANIZAR = "ivva:organizar";
/** A partir deste tamanho é "texto corrido", com vários assuntos. */
export const TEXTO_PARA_ORGANIZAR = 600;

export type PedidoOrganizar = { texto: string; substituirId?: string | null };

export function pedirOrganizacao(detail: PedidoOrganizar) {
  window.dispatchEvent(new CustomEvent<PedidoOrganizar>(EVENTO_ORGANIZAR, { detail }));
}

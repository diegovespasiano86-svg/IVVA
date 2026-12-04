// Leitura da base de conhecimento em lotes: o arquivo fica no armazenamento do negócio
// e cada lote é lido num pedido próprio, então não há limite de tamanho para o cliente.

/** O caminho precisa ser da pasta do próprio negócio (o armazenamento também confere). */
export const caminhoDoNegocio = (caminho: string, tenantId: string) =>
  caminho.startsWith(`${tenantId}/`) && !caminho.includes("..");

export const nomeSeguro = (nome: string) => nome.replace(/[^\w.\-]+/g, "_").slice(-120) || "arquivo";

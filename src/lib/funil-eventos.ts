/** Momentos que fazem o cartão andar. "venda" é a coluna de quem comprou. */
export const EVENTOS_FUNIL = [
  { id: "primeira", titulo: "Cliente mandou a primeira mensagem", como: "Automático", padrao: 1 },
  { id: "preco", titulo: "Pediu preço ou detalhes", como: "Lê a conversa", padrao: 2 },
  { id: "proposta", titulo: "Recebeu uma proposta", como: "Lê a conversa", padrao: 3 },
  { id: "horario", titulo: "Marcou horário", como: "Agenda do app", padrao: 3 },
  { id: "comprou", titulo: "Disse que quer fechar, comprou ou pagou", como: "Lê a conversa", padrao: 3 },
  { id: "venda", titulo: "Venda feita", como: "Coluna de quem comprou", padrao: -1 },
  { id: "desistiu", titulo: "Desistiu", como: "Lê a conversa e anota o motivo", padrao: -2 },
] as const;

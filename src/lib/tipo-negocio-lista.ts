export type TipoNegocio = "produtos" | "servicos" | "ambos";

export const TIPOS_NEGOCIO: { id: TipoNegocio; nome: string; texto: string; muda: string[] }[] = [
  { id: "produtos", nome: "Vendo produtos", texto: "Loja, delivery, distribuidora, comida", muda: ["Catálogo com foto, preço e estoque", "Pedido anotado e aceito pela equipe", "Entrega por bairro e Pix", "Gráficos e ranking de produtos"] },
  { id: "servicos", nome: "Presto serviços", texto: "Dentista, estética, salão, oficina", muda: ["Serviços com duração, foto e preço", "Agenda por profissional", "Confirmação de horário pela equipe", "Gráficos e ranking de serviços"] },
  { id: "ambos", nome: "Os dois", texto: "Vende produto e também marca horário", muda: ["Produtos e serviços no mesmo catálogo", "Pedidos e agenda no mesmo robô", "Orçamento para o que é sob medida", "Gráficos separados para cada um"] },
];

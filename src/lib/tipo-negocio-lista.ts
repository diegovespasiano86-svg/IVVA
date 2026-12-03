export type TipoNegocio = "produtos" | "servicos" | "ambos";

export const TIPOS_NEGOCIO: { id: TipoNegocio; nome: string; texto: string; muda: string[] }[] = [
  { id: "produtos", nome: "Vendo produtos", texto: "Loja, delivery, distribuidora, comida", muda: ["Catálogo com foto, preço e estoque", "Pedidos anotados e aceitos pela equipe", "Gráficos e ranking de produtos"] },
  { id: "servicos", nome: "Presto serviços", texto: "Dentista, estética, salão, oficina", muda: ["Agenda e horários em destaque", "Serviços e duração no catálogo", "Gráficos e ranking de serviços"] },
  { id: "ambos", nome: "Os dois", texto: "Vende produto e também marca horário", muda: ["Produtos e serviços no mesmo catálogo", "Pedidos e agenda no mesmo sistema", "Gráficos e rankings separados para cada um"] },
];

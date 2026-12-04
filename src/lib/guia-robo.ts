// A conversa de orientação da Ivva: o que o robô já sabe, o que falta e como perguntar ao dono.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ehExemploGenerico } from "@/lib/organizador-plano";

export type PassoGuia = {
  id: string;
  titulo: string;
  essencial: boolean;
  feito: boolean;
  pergunta: string;
  dica: string;
  exemplo: string;
};

export type Guia = { passos: PassoGuia[]; exemplosGenericos: number; camposEmBranco: number; temAlgo: boolean };

const normalizar = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export async function carregarGuia(supabase: SupabaseClient): Promise<Guia> {
  const [{ data: tenant }, { data: base }, { data: itens }] = await Promise.all([
    supabase.from("tenants").select("identidade_assistente, horarios_semana").maybeSingle(),
    supabase.from("knowledge_base").select("conteudo, categoria, tipo").limit(2000),
    supabase.from("products").select("preco, tipo").neq("tipo", "insumo").eq("ativo", true).limit(1000),
  ]);

  const id = (tenant?.identidade_assistente ?? {}) as { nome_assistente?: string; tom?: string; regras?: string[] };
  const entradas = (base ?? []) as { conteudo: string; categoria: string | null; tipo: string | null }[];
  const reais = entradas.filter((e) => !ehExemploGenerico(e.conteudo, e.tipo));
  const texto = normalizar(reais.map((e) => e.conteudo).join("\n"));
  const temCategoria = (c: string) => reais.some((e) => e.categoria === c);
  const tem = (re: RegExp) => re.test(texto);

  const passo = (id: string, essencial: boolean, feito: boolean, titulo: string, pergunta: string, dica: string, exemplo: string): PassoGuia => ({
    id,
    essencial,
    feito,
    titulo,
    pergunta,
    dica,
    exemplo,
  });

  const passos = [
    passo("nome", true, Boolean(id.nome_assistente), "Nome de quem atende", "Qual é o nome de quem vai atender seus clientes?", "Um nome curto deixa a conversa mais humana.", "A atendente se chama Ana."),
    passo("tom", true, Boolean(id.tom), "Tom de voz", "Como você quer que o atendimento soe?", "Pense em como o seu melhor vendedor fala.", "Tom acolhedor e direto, como um bom comercial, com poucos emojis."),
    passo(
      "regras",
      true,
      (id.regras ?? []).length > 0,
      "Regras de atendimento",
      "O que o robô deve sempre fazer, e o que nunca pode fazer?",
      "Escreva como quem treina um funcionário novo: o que perguntar, quando chamar você e o que não prometer.",
      "Sempre perguntar nome e sobrenome. Nunca prometer desconto. Se for empresa, perguntar o nome dela.",
    ),
    passo(
      "oferta",
      true,
      (itens ?? []).length > 0 || temCategoria("servicos"),
      "Serviços e produtos",
      "O que você vende? Liste os serviços ou produtos.",
      "Um por linha, com duração (se for serviço) ou tamanho e embalagem (se for produto).",
      "Corte feminino, 45 minutos. Escova, 30 minutos.",
    ),
    passo(
      "precos",
      true,
      (itens ?? []).some((i) => Number(i.preco) > 0) || tem(/r\$\s?\d/),
      "Preços (vão para o Catálogo)",
      "Quanto custa cada serviço ou produto?",
      "Preço certo vai direto para o Catálogo. Se o preço varia, diga a partir de quanto e do que depende. Se prefere não informar, escreva isso como regra.",
      "Corte feminino R$ 90. Escova a partir de R$ 60, conforme o comprimento.",
    ),
    passo(
      "horarios",
      true,
      Boolean(tenant?.horarios_semana) || (temCategoria("horarios") && tem(/\d{1,2}\s?(h|:\d{2})/)),
      "Horário de funcionamento",
      "Em quais dias e horários você atende?",
      "Diga dia a dia. É por aqui que o robô oferece horários e responde se está aberto.",
      "Segunda a sexta das 9h às 18h, sábado das 9h às 13h, domingo fechado.",
    ),
    passo(
      "pagamento",
      true,
      tem(/\bpix\b|cartao|dinheiro|boleto|faturad/),
      "Formas de pagamento",
      "Quais formas de pagamento você aceita?",
      "Informe parcelamento, sinal e prazo, se houver.",
      "Pix, cartão em até 3x sem juros e dinheiro.",
    ),
    passo(
      "politicas",
      true,
      temCategoria("politicas") || tem(/cancel|remarc|devolu|troca|atras|garantia|pedido minimo/),
      "Políticas e combinados",
      "Como funciona cancelamento, atraso, troca ou pedido mínimo?",
      "São as respostas que mais evitam dor de cabeça.",
      "Cancelamento sem custo até 24 horas antes. Tolerância de 15 minutos de atraso.",
    ),
    passo(
      "endereco",
      true,
      tem(/endereco|\brua\b|avenida|\bav\.|bairro|\bcep\b|rodovia|localizad|domicilio|somente online|100% online/),
      "Endereço ou área de atendimento",
      "Onde fica o negócio, ou quais regiões você atende?",
      "Se entrega, diga cidades e prazos. Se é tudo online, diga também.",
      "Rua das Flores, 120, Centro. Entregamos em Barbacena e região em até 2 dias.",
    ),
    passo("promocoes", false, temCategoria("promocoes") || tem(/promoc|desconto|combo|cupom|fidelidade/), "Promoções", "Tem alguma promoção, pacote ou vantagem?", "Coloque a validade, para o robô não oferecer o que acabou.", "10% na primeira compra até 31/12."),
    passo("equipe", false, temCategoria("equipe") || tem(/equipe|profissional|especialista|fundad/), "Quem é o time", "Quem atende e qual a especialidade de cada um?", "Ajuda o robô a passar confiança.", "A Júlia cuida de coloração e o Marcos de cortes masculinos."),
    passo("faq", false, temCategoria("faq"), "Perguntas frequentes", "Quais dúvidas seus clientes mais fazem, e como você responde?", "Pense nas últimas conversas do seu WhatsApp.", "Tem estacionamento? Sim, gratuito na frente da loja."),
  ];

  return {
    passos,
    exemplosGenericos: entradas.length - reais.length,
    camposEmBranco: reais.filter((e) => /\[\s*preencher/i.test(e.conteudo)).length,
    temAlgo: reais.length > 0 || (itens ?? []).length > 0 || (id.regras ?? []).length > 0,
  };
}

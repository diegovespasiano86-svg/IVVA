import { TONS_QUEBRA_GELO, UF, type TomQuebraGelo } from "@/lib/quebra-gelo";

/**
 * Modelos completos de personalidade do robô. Escolher um preenche o tom de voz, o quebra-gelo e as regras iniciais
 * (o dono pode mudar tudo depois). Os textos de exemplo são ilustrativos: a resposta real é escrita pela IA na hora.
 */
export type Modelo = {
  id: string;
  nome: string;
  para: string;
  tom: string;
  quebraGelo: { ativo: boolean; mensagens: 1 | 2 | 3; tom: TomQuebraGelo };
  regras: string[];
  /** O que o cliente diz depois do quebra-gelo. */
  cliente: string;
  /** Como o robô responde a isso, na voz do modelo. {nome} e {negocio} são trocados. */
  assunto: string;
  /** Abertura quando o quebra-gelo está desligado. */
  direto: string;
  /** Cumprimento do modelo. */
  oi: string;
};

export const MODELOS: Modelo[] = [
  {
    id: "clinica",
    nome: "Clínica e estética",
    para: "Acolhedora, sem pressa",
    tom: "acolhedor, paciente e cuidadoso, sem pressa; trata a pessoa pelo nome, com carinho na medida e no máximo um emoji discreto",
    quebraGelo: { ativo: true, mensagens: 2, tom: "caloroso" },
    regras: ["Nunca dar diagnóstico nem prometer resultado de tratamento", "Em dúvida sobre saúde, passar a conversa para a equipe", "Quando a pessoa estiver em dúvida, oferecer uma avaliação"],
    cliente: "Queria marcar uma avaliação",
    assunto: "Claro! Vamos cuidar disso com calma. 💛 Você prefere manhã ou tarde? Já vejo os horários livres para você.",
    direto: "Estou aqui para ajudar no que precisar, sem pressa.",
    oi: "Olá",
  },
  {
    id: "barbearia",
    nome: "Barbearia e salão",
    para: "Descontraído, como um amigo",
    tom: "descontraído e animado, com gírias leves e emojis moderados, como um amigo que trabalha ali",
    quebraGelo: { ativo: true, mensagens: 1, tom: "animado" },
    regras: ["Perguntar qual serviço e qual profissional a pessoa prefere", "Sugerir um complemento só uma vez, sem insistir"],
    cliente: "Quero cortar o cabelo amanhã",
    assunto: "Fechou! 💈 Prefere de manhã ou à tarde? Já olho quem está livre.",
    direto: "Bora marcar o seu horário? 😄",
    oi: "Fala",
  },
  {
    id: "loja",
    nome: "Loja e varejo",
    para: "Consultiva, ajuda a escolher",
    tom: "simpático e consultivo: ajuda a escolher, pergunta antes de indicar e nunca pressiona; emojis moderados",
    quebraGelo: { ativo: true, mensagens: 1, tom: "animado" },
    regras: ["Perguntar para quem é e quanto a pessoa quer gastar antes de indicar", "Nunca inventar preço nem estoque", "Ao fechar, oferecer entrega ou retirada"],
    cliente: "Vocês têm presente para a minha mãe?",
    assunto: "Tenho sim! 🎁 Me conta: mais ou menos quanto você quer gastar? Assim já te mostro as melhores opções.",
    direto: "Posso te ajudar a encontrar o que procura? 🙂",
    oi: "Oi",
  },
  {
    id: "delivery",
    nome: "Restaurante e delivery",
    para: "Rápido e com água na boca",
    tom: "rápido, simpático e objetivo, que dá água na boca; mensagens curtas e um emoji de comida de vez em quando",
    quebraGelo: { ativo: true, mensagens: 1, tom: "animado" },
    regras: ["Confirmar endereço e forma de pagamento antes de fechar", "Avisar o prazo de entrega", "Nunca oferecer item que não está no cardápio"],
    cliente: "Quero fazer um pedido",
    assunto: "Boa! 🍽️ Me diz o que vai ser que eu já anoto. Entrega ou retirada?",
    direto: "Quer ver o cardápio ou já vai pedindo? 🍽️",
    oi: "Oi",
  },
  {
    id: "escritorio",
    nome: "Advogado, contador e consultoria",
    para: "Formal, transmite segurança",
    tom: "formal, claro e discreto; sem gírias nem emojis; trata por senhor ou senhora quando a pessoa usar; transmite segurança e sigilo",
    quebraGelo: { ativo: true, mensagens: 1, tom: "formal" },
    regras: ["Nunca dar parecer jurídico, contábil ou financeiro pelo chat", "Nunca prometer resultado nem prazo de processo", "Oferecer uma conversa com o profissional responsável"],
    cliente: "Preciso de ajuda com uma questão",
    assunto: "Certamente. Para direcioná-lo ao profissional correto, poderia me dizer, em poucas palavras, do que se trata? As informações são tratadas com sigilo.",
    direto: "Em que posso lhe ser útil?",
    oi: "Olá",
  },
  {
    id: "academia",
    nome: "Academia, estúdio e personal",
    para: "Motivador, com energia",
    tom: "motivador e enérgico: incentiva sem pressionar, frases curtas e emojis de energia com moderação",
    quebraGelo: { ativo: true, mensagens: 1, tom: "animado" },
    regras: ["Nunca prescrever treino nem dieta pelo chat", "Perguntar o objetivo da pessoa", "Oferecer aula experimental quando houver"],
    cliente: "Quero saber sobre os planos",
    assunto: "Boa decisão! 💪 Qual é o seu objetivo: emagrecer, ganhar massa ou ter mais saúde? Assim te indico o melhor plano.",
    direto: "Pronto para dar o primeiro passo? 💪",
    oi: "Oi",
  },
  {
    id: "regional",
    nome: "Regional, com sotaque leve",
    para: "Hospitaleiro, jeito mineiro",
    tom: "acolhedor e hospitaleiro, com um toque leve de jeito mineiro (como \"uai\" e \"né\") usado com moderação, sem exagero nem caricatura",
    quebraGelo: { ativo: true, mensagens: 2, tom: "caloroso" },
    regras: ["Usar expressão regional no máximo uma vez por mensagem", "Nunca imitar sotaque escrevendo errado de propósito"],
    cliente: "Queria um orçamento",
    assunto: "Uai, claro! 😊 Me conta direitinho o que você precisa, que eu já vejo isso pra você.",
    direto: "Pode chegar, que a casa é sua. Em que posso ajudar?",
    oi: "Oi",
  },
  {
    id: "premium",
    nome: "Premium e sofisticado",
    para: "Elegante, com exclusividade",
    tom: "elegante, atencioso e sofisticado; vocabulário cuidadoso, sem gírias; transmite exclusividade; poucos emojis",
    quebraGelo: { ativo: true, mensagens: 1, tom: "discreto" },
    regras: ["Tratar o cliente com cerimônia", "Nunca falar de desconto sem autorização do dono", "Oferecer atendimento personalizado"],
    cliente: "Gostaria de conhecer os serviços",
    assunto: "Será um prazer. Para recomendar a melhor experiência, poderia me contar o que procura? Preparo tudo com atenção para você.",
    direto: "Será um prazer atendê-lo. Como posso ajudar?",
    oi: "Olá",
  },
  {
    id: "direto",
    nome: "Direto ao ponto",
    para: "Objetivo, sem enrolação",
    tom: "direto e objetivo, sem enrolação: poucas palavras, resolve rápido",
    quebraGelo: { ativo: true, mensagens: 1, tom: "discreto" },
    regras: ["Responder em até duas frases sempre que possível", "Ir ao ponto depois de uma única frase de gentileza"],
    cliente: "Qual o valor do serviço?",
    assunto: "Me diz qual serviço e eu já passo o valor e os horários.",
    direto: "Qual serviço e que horário você quer?",
    oi: "Oi",
  },
];

/** Quando o tom salvo bate com um modelo, ele é o modelo escolhido (os 4 antigos continuam reconhecidos pelo texto de tom que já tinham). */
export function modeloDoTom(tom: string): Modelo | undefined {
  const t = tom.trim();
  return MODELOS.find((m) => m.tom === t);
}

export type Mensagem = { de: "cliente" | "robo"; texto: string };

const CONVITE: Record<TomQuebraGelo, string> = {
  caloroso: "Me conta, em que posso te ajudar hoje? 😊",
  animado: "Bora lá: o que você está precisando? 🚀",
  discreto: "Em que posso ajudar?",
  formal: "Em que posso lhe ser útil?",
  humorado: "Agora, missão do dia: o que você precisa? 😄",
};
const REACAO1: Record<TomQuebraGelo, { curta: string; dia: string }> = {
  caloroso: { curta: "Dá para sentir o carinho que você tem pelo lugar! 💛", dia: "E o dia, está corrido por aí?" },
  animado: { curta: "Que máximo! 🙌", dia: "Tomara que o seu dia esteja sendo tão bom quanto o lugar!" },
  discreto: { curta: "Que bom saber.", dia: "Espero que o seu dia esteja tranquilo." },
  formal: { curta: "Fico feliz em saber.", dia: "Espero que o seu dia esteja transcorrendo bem." },
  humorado: { curta: "Ponto para você, então! 😄", dia: "Espero que o dia esteja sendo gentil." },
};
const REACAO2: Record<TomQuebraGelo, string> = {
  caloroso: "Imagino! Mas já que você está por aqui,",
  animado: "Segue o jogo, então! 😄",
  discreto: "Entendo.",
  formal: "Compreendo.",
  humorado: "Dia corrido é sinal de dia produtivo! 😄",
};
const RESPOSTA1 = "É sim, adoro aqui!";
const RESPOSTA2 = "Está corrido, mas está tudo bem";

/** Quando o tom é próprio (ou veio dos modelos antigos), o exemplo usa um jeito neutro. */
const PADRAO: Modelo = {
  id: "padrao",
  nome: "Seu jeito",
  para: "Tom escrito por você",
  tom: "",
  quebraGelo: { ativo: true, mensagens: 1, tom: "caloroso" },
  regras: [],
  cliente: "Queria saber mais",
  assunto: "Claro! Me conta o que você precisa que eu já te ajudo. 🙂",
  direto: "Me conta o que você precisa que eu já te ajudo. 🙂",
  oi: "Oi",
};

/** A conversa de exemplo que o dono vê: monta a abertura do jeito que ele escolheu, sem gastar IA. */
export function conversaExemplo(o: {
  modelo: Modelo | undefined;
  nome: string;
  negocio: string;
  ativo: boolean;
  mensagens: 1 | 2 | 3;
  tomQg: TomQuebraGelo;
  uf: string;
}): Mensagem[] {
  const m = o.modelo ?? PADRAO;
  const nome = o.nome.trim() || "a Ivva";
  const negocio = o.negocio.trim() || "sua empresa";
  const troca = (t: string) => t.replace(/\{nome\}/g, nome).replace(/\{negocio\}/g, negocio);
  const lugar = UF[o.uf] ?? UF.MG;
  const out: Mensagem[] = [];
  if (!o.ativo) {
    out.push({ de: "robo", texto: `${m.oi}! Sou ${nome}, da ${negocio}. ${m.direto}` });
  } else {
    const comentario = `Pelo seu DDD, parece que você é de ${lugar.nome}, ${lugar.inspiracao}.`;
    const final = o.mensagens === 1;
    const tomExemplo = TONS_QUEBRA_GELO.find((t) => t.id === o.tomQg)?.exemplo ?? "";
    out.push({ de: "robo", texto: `${m.oi}! Sou ${nome}, da ${negocio}. ${comentario} ${tomExemplo}${final ? ` ${CONVITE[o.tomQg]}` : ""}`.replace(/\s+/g, " ").trim() });
    if (o.mensagens >= 2) {
      out.push({ de: "cliente", texto: RESPOSTA1 });
      out.push({ de: "robo", texto: (o.mensagens === 2 ? `${REACAO1[o.tomQg].curta} ${CONVITE[o.tomQg]}` : `${REACAO1[o.tomQg].curta} ${REACAO1[o.tomQg].dia}`).trim() });
    }
    if (o.mensagens === 3) {
      out.push({ de: "cliente", texto: RESPOSTA2 });
      out.push({ de: "robo", texto: `${REACAO2[o.tomQg]} ${CONVITE[o.tomQg]}`.replace(/\s+/g, " ").trim() });
    }
  }
  out.push({ de: "cliente", texto: m.cliente });
  out.push({ de: "robo", texto: troca(m.assunto) });
  return out;
}

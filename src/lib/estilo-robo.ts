/**
 * Jeito do robô escolhido pelo dono em Regras do robô: como chama o cliente, como fecha, como fala e explica do produto
 * e como faz o pós-venda. Nada vem escolhido: sem escolha, o robô segue o comportamento padrão de sempre.
 */
export type Opcao = { id: string; nome: string; texto: string };
export type GrupoId =
  | "formalidade" | "emoji" | "tamanho" | "humor" | "iniciativa"
  | "saudacao" | "nome_uso" | "tratamento" | "despedida"
  | "fechamento" | "preco" | "complemento"
  | "produto_fala" | "produto_explica"
  | "pos_venda" | "pos_venda_voltar";
export type Estilo = Partial<Record<GrupoId, string>>;

export const GRUPOS: Record<GrupoId, { titulo: string; opcoes: Opcao[] }> = {
  formalidade: {
    titulo: "Formalidade",
    opcoes: [
      { id: "informal", nome: "Informal", texto: "Fale de modo informal, como numa conversa entre conhecidos." },
      { id: "neutro", nome: "Neutro", texto: "Fale de modo cordial e neutro, nem muito formal nem cheio de gírias." },
      { id: "formal", nome: "Formal", texto: "Fale de modo formal e respeitoso, sem gírias." },
    ],
  },
  emoji: {
    titulo: "Emojis",
    opcoes: [
      { id: "nenhum", nome: "Nenhum", texto: "Não use emojis." },
      { id: "poucos", nome: "Poucos", texto: "Use no máximo um emoji por mensagem, só quando combinar." },
      { id: "muitos", nome: "Muitos", texto: "Use emojis com frequência para deixar a conversa leve." },
    ],
  },
  tamanho: {
    titulo: "Tamanho das mensagens",
    opcoes: [
      { id: "curtas", nome: "Curtas", texto: "Escreva mensagens bem curtas, com uma ideia por mensagem." },
      { id: "medias", nome: "Médias", texto: "Escreva mensagens de tamanho médio, com o contexto suficiente." },
      { id: "detalhadas", nome: "Detalhadas", texto: "Quando for preciso, escreva mensagens mais completas, ainda organizadas e fáceis de ler." },
    ],
  },
  humor: {
    titulo: "Humor",
    opcoes: [
      { id: "serio", nome: "Sério", texto: "Mantenha um tom sério e profissional, sem brincadeiras." },
      { id: "leve", nome: "Leve", texto: "Seja leve e simpático, com um toque de bom humor quando couber." },
      { id: "divertido", nome: "Divertido", texto: "Seja divertido e descontraído, com brincadeiras leves, nunca à custa do cliente." },
    ],
  },
  iniciativa: {
    titulo: "Iniciativa na conversa",
    opcoes: [
      { id: "responde", nome: "Só responde", texto: "Responda só o que foi perguntado, sem sugerir mais nada." },
      { id: "sugere", nome: "Sugere o próximo passo", texto: "Depois de responder, sugira o próximo passo, uma vez." },
      { id: "conduz", nome: "Conduz a conversa", texto: "Conduza a conversa: faça perguntas para entender a necessidade e leve a pessoa ao próximo passo." },
    ],
  },
  saudacao: {
    titulo: "Saudação",
    opcoes: [
      { id: "horario", nome: "Pelo horário", texto: "Cumprimente de acordo com o horário (bom dia, boa tarde, boa noite)." },
      { id: "simples", nome: "Simples", texto: "Cumprimente de forma simples (oi, olá), sem citar o período do dia." },
    ],
  },
  despedida: {
    titulo: "Como encerrar a conversa",
    opcoes: [
      { id: "direta", nome: "Direta", texto: "Ao encerrar, despeça-se em uma frase curta e objetiva." },
      { id: "calorosa", nome: "Calorosa", texto: "Ao encerrar, despeça-se com carinho e deixe a porta aberta." },
      { id: "gentil", nome: "Gentil", texto: "Ao encerrar, agradeça a atenção da pessoa e despeça-se com educação e delicadeza." },
      { id: "convite", nome: "Com convite", texto: "Ao encerrar, convide a pessoa a voltar sempre que precisar." },
    ],
  },
  preco: {
    titulo: "Quando falar de preço",
    opcoes: [
      { id: "logo", nome: "Logo que perguntam", texto: "Quando perguntarem o preço, informe logo, sem rodeios." },
      { id: "entender", nome: "Depois de entender", texto: "Antes de falar de preço, entenda o que a pessoa precisa e só então apresente os valores. Se ela insistir, informe na hora." },
    ],
  },
  complemento: {
    titulo: "Oferecer algo a mais ao fechar",
    opcoes: [
      { id: "sugerir", nome: "Sugerir um complemento", texto: "Ao fechar, sugira um complemento relacionado, uma única vez." },
      { id: "nao", nome: "Só se pedirem", texto: "Não sugira complementos por conta própria." },
    ],
  },
  nome_uso: {
    titulo: "Quantas vezes usar o nome da pessoa",
    opcoes: [
      { id: "inicio", nome: "Só ao cumprimentar", texto: "Use o nome da pessoa só ao cumprimentar e em momentos que importam (confirmar um horário, agradecer). Nas outras mensagens, não repita o nome." },
      { id: "natural", nome: "De vez em quando", texto: "Use o nome da pessoa de vez em quando, com naturalidade, sem repetir em toda frase." },
      { id: "sempre", nome: "Em quase toda mensagem", texto: "Chame a pessoa pelo nome em quase todas as mensagens, como quem fala com um conhecido." },
    ],
  },
  tratamento: {
    titulo: "Como chamar o cliente",
    opcoes: [
      { id: "primeiro_nome", nome: "Só o primeiro nome", texto: "Trate a pessoa só pelo primeiro nome, nunca pelo sobrenome." },
      { id: "querido", nome: "Querido(a)", texto: "Chame a pessoa de 'querido(a)' em vez de usar o nome (escreva exatamente 'querido(a)', sem adivinhar o gênero)." },
      { id: "amigo", nome: "Amigo(a)", texto: "Chame a pessoa de 'amigo(a)' em vez de usar o nome (escreva exatamente 'amigo(a)', sem adivinhar o gênero)." },
      { id: "sem_nome", nome: "Sem usar o nome", texto: "Não use o nome da pessoa nas mensagens." },
    ],
  },
  fechamento: {
    titulo: "Como o robô fecha a venda ou o agendamento",
    opcoes: [
      { id: "neutro", nome: "Neutro", texto: "Ao fechar, seja neutro e objetivo, sem pressionar nem festejar: pergunte se pode seguir." },
      { id: "caloroso", nome: "Caloroso", texto: "Ao fechar, seja caloroso e acolhedor: mostre que ficou feliz em ajudar e convide a pessoa a seguir." },
      { id: "direto", nome: "Mais direto", texto: "Ao fechar, seja direto: assim que a pessoa demonstrar interesse, proponha o próximo passo (reservar, agendar, fechar) em uma frase." },
      { id: "consultivo", nome: "Consultivo", texto: "Ao fechar, seja consultivo: confirme que a opção atende ao que a pessoa contou e só então proponha o próximo passo." },
    ],
  },
  produto_fala: {
    titulo: "Como falar do produto ou serviço",
    opcoes: [
      { id: "animado", nome: "Animado", texto: "Ao falar do produto ou serviço, use entusiasmo e energia positiva, destacando o que há de melhor, sem exagerar nem inventar." },
      { id: "neutro", nome: "Neutro", texto: "Ao falar do produto ou serviço, seja neutro e informativo, sem adjetivos exagerados." },
      { id: "sofisticado", nome: "Sofisticado", texto: "Ao falar do produto ou serviço, use elegância e cuidado com as palavras, valorizando qualidade e exclusividade, sem inventar." },
    ],
  },
  produto_explica: {
    titulo: "Como explicar o produto ou serviço",
    opcoes: [
      { id: "curto", nome: "Só o essencial", texto: "Ao explicar, diga só o essencial em uma ou duas frases e ofereça detalhar se a pessoa quiser." },
      { id: "completo", nome: "Completo", texto: "Ao explicar, dê o contexto completo (o que é, para quem serve, como funciona), em mensagens curtas e em sequência." },
      { id: "exemplos", nome: "Com exemplos", texto: "Ao explicar, use um exemplo prático do dia a dia da pessoa para ela entender, sem inventar fatos do negócio." },
    ],
  },
  pos_venda_voltar: {
    titulo: "No pós-venda, convidar a voltar?",
    opcoes: [
      { id: "convidar", nome: "Convidar a voltar e indicar", texto: "No pós-venda, convide a pessoa a voltar e a indicar para amigos." },
      { id: "agradecer", nome: "Só agradecer", texto: "No pós-venda, só agradeça e pergunte como foi, sem convidar para mais nada." },
    ],
  },
  pos_venda: {
    titulo: "Jeito do pós-venda",
    opcoes: [
      { id: "caloroso", nome: "Caloroso", texto: "calorosa, agradecendo de coração e mostrando cuidado" },
      { id: "profissional", nome: "Profissional", texto: "profissional e cordial, agradecendo e se colocando à disposição" },
      { id: "animado", nome: "Animado", texto: "animada e leve, celebrando a escolha da pessoa" },
      { id: "breve", nome: "Breve", texto: "breve e discreta, em uma ou duas frases" },
    ],
  },
};

/** O que veio do banco, só com opções que existem. */
export function lerEstilo(v: unknown): Estilo {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Estilo = {};
  for (const g of Object.keys(GRUPOS) as GrupoId[]) {
    if (GRUPOS[g].opcoes.some((x) => x.id === o[g])) out[g] = o[g] as string;
  }
  return out;
}

/** Trecho do prompt do robô. Vazio quando o dono não escolheu nada. */
export function trechoEstilo(e: Estilo | null | undefined): string {
  if (!e) return "";
  const linhas: string[] = [];
  for (const g of Object.keys(GRUPOS) as GrupoId[]) {
    if (g === "pos_venda") continue;
    const o = GRUPOS[g].opcoes.find((x) => x.id === e[g]);
    if (o) linhas.push(`- ${o.texto}`);
  }
  const pv = GRUPOS.pos_venda.opcoes.find((x) => x.id === e.pos_venda);
  if (pv) linhas.push(`- No pós-venda (depois de uma compra ou de um atendimento já feito), fale de forma ${pv.texto}.`);
  if (!linhas.length) return "";
  return `JEITO ESCOLHIDO PELO DONO (vale mais do que o tom geral se houver conflito):\n${linhas.join("\n")}`;
}

/** Texto padrão do pós-venda no jeito escolhido (quando o dono não escreveu o próprio). */
export const POS_VENDA_PADRAO: Record<string, string> = {
  caloroso: "Oi {nome}! Passando para agradecer de coração pelo seu {servico} com a gente. 💛 Como foi? A sua opinião é muito importante para nós.",
  profissional: "Olá {nome}. Agradecemos pelo seu {servico}. Gostaríamos de saber como foi a sua experiência. Estamos à disposição.",
  animado: "Oi {nome}! 🎉 Como foi seu {servico} com a gente? Conta pra mim, adoraríamos saber!",
  breve: "Oi {nome}! Como foi seu {servico}?",
};

/** Coloca o nome do cliente no texto do jeito que o dono escolheu. Sem nome, tira o {nome} e arruma a pontuação. */
export function aplicarNome(texto: string, nomeCompleto: string | null | undefined, tratamento: string | undefined): string {
  const partes = (nomeCompleto ?? "").trim().split(/\s+/).filter((p) => p && !/\d/.test(p));
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const nome = tratamento === "sem_nome" ? "" : tratamento === "querido" ? "querido(a)" : tratamento === "amigo" ? "amigo(a)" : cap(partes[0] ?? "");
  if (nome) return texto.replace(/\{nome\}/g, nome);
  return texto.replace(/,?\s*\{nome\}/g, "").replace(/\s+([!?.,])/g, "$1");
}

export type Fala = { de: "cliente" | "robo"; texto: string };

/** Exemplos de conversa para cada grupo, só para o dono enxergar o efeito (não são respostas reais da IA). */
export function exemploDoGrupo(g: GrupoId, escolha: string | undefined, nome = "Maria Souza"): Fala[] {
  const p = nome.split(" ")[0];
  const e = escolha ?? "";
  switch (g) {
    case "formalidade":
      return [{ de: "cliente", texto: "Oi, vocês atendem hoje?" }, { de: "robo", texto: e === "informal" ? "Oi! Atendemos sim, pode mandar o que precisa." : e === "formal" ? "Olá. Sim, atendemos hoje. Em que posso auxiliá-lo(a)?" : "Olá! Sim, atendemos hoje. Como posso ajudar?" }];
    case "emoji":
      return [{ de: "cliente", texto: "Obrigada!" }, { de: "robo", texto: e === "nenhum" ? "Por nada! Fico à disposição." : e === "muitos" ? "Por nada! 😊 Fico à disposição! 🙌✨" : "Por nada! Fico à disposição. 🙂" }];
    case "tamanho":
      return [
        { de: "cliente", texto: "Como funciona o agendamento?" },
        ...(e === "detalhadas"
          ? [{ de: "robo" as const, texto: "Funciona assim: você escolhe o dia e o horário que preferir." }, { de: "robo" as const, texto: "Eu confirmo na agenda, te envio um lembrete antes e, se precisar remarcar, é só me avisar por aqui." }]
          : [{ de: "robo" as const, texto: e === "curtas" ? "É rápido: você escolhe o dia e o horário." : "É simples: você escolhe o dia e o horário, eu confirmo na agenda e te mando um lembrete antes." }]),
      ];
    case "humor":
      return [{ de: "cliente", texto: "Estou sem tempo hoje..." }, { de: "robo", texto: e === "serio" ? "Entendo. Posso reservar outro horário, quando for melhor para você." : e === "divertido" ? "Agenda cheia é sinal de sucesso! 😄 A gente encaixa quando você puder." : "Dia corrido, né? Sem problema, a gente encaixa quando der." }];
    case "iniciativa":
      return [{ de: "cliente", texto: "Qual o horário de funcionamento?" }, { de: "robo", texto: e === "sugere" ? "Funcionamos das 9h às 18h. Quer que eu já veja um horário para você?" : e === "conduz" ? "Funcionamos das 9h às 18h. Para eu te indicar o melhor, me conta: o que você está procurando?" : "Funcionamos das 9h às 18h." }];
    case "saudacao":
      return [{ de: "cliente", texto: "Oi" }, { de: "robo", texto: e === "simples" ? "Oi! Como posso ajudar?" : "Boa tarde! Como posso ajudar?" }];
    case "despedida":
      return [{ de: "cliente", texto: "Era só isso, obrigada" }, { de: "robo", texto: e === "direta" ? "Por nada! Até logo." : e === "gentil" ? "Agradeço a sua atenção. Fico à disposição sempre que precisar. Tenha um ótimo dia." : e === "convite" ? "Disponha! Quando precisar, é só chamar por aqui." : "Eu que agradeço! Foi um prazer falar com você. Um abraço! 💛" }];
    case "preco":
      return [{ de: "cliente", texto: "Quanto custa?" }, { de: "robo", texto: e === "entender" ? "Para te passar o valor certo, me conta o que você precisa? Assim indico a melhor opção." : "O valor é R$ 80,00. Quer que eu reserve?" }];
    case "complemento":
      return [{ de: "cliente", texto: "Quero fechar esse." }, { de: "robo", texto: e === "sugerir" ? "Combinado! Aproveitando: muita gente leva também um complemento. Quer incluir?" : "Combinado! Já deixo reservado." }];
    case "pos_venda_voltar":
      return [{ de: "cliente", texto: "Adorei, obrigada!" }, { de: "robo", texto: e === "agradecer" ? "Que bom que gostou! Obrigado pelo retorno." : "Que bom que gostou! 💛 Quando quiser voltar, é só chamar. E se indicar uma amiga, ela vai adorar." }];
    case "nome_uso":
      return [
        { de: "cliente", texto: "Oi, queria saber os horários" },
        { de: "robo", texto: `Oi, ${p}! Claro, já te passo os horários.` },
        { de: "cliente", texto: "Pode ser sexta?" },
        { de: "robo", texto: e === "sempre" ? `Pode sim, ${p}! ${p}, prefere de manhã ou à tarde?` : e === "inicio" ? "Pode sim! Prefere de manhã ou à tarde?" : `Pode sim! Prefere de manhã ou à tarde, ${p}?` },
      ];
    case "tratamento":
      return [{ de: "cliente", texto: "Oi, tudo bem?" }, { de: "robo", texto: e === "querido" ? "Oi, querido(a)! Como posso ajudar?" : e === "amigo" ? "Oi, amigo(a)! Como posso ajudar?" : e === "sem_nome" ? "Oi! Como posso ajudar?" : `Oi, ${p}! Como posso ajudar?` }];
    case "fechamento":
      return [
        { de: "cliente", texto: "Gostei! Como faço para fechar?" },
        {
          de: "robo",
          texto:
            e === "caloroso" ? "Fico muito feliz em ajudar! 💛 Quer que eu já deixe tudo reservado para você?" : e === "direto" ? "Fechado? Me confirma e eu finalizo agora." : e === "consultivo" ? "Pelo que você me contou, essa é a melhor opção. Quer que eu reserve, ou prefere ver outra antes?" : "Posso reservar para você?",
        },
      ];
    case "produto_fala":
      return [
        { de: "cliente", texto: "Me fala desse produto?" },
        { de: "robo", texto: e === "animado" ? "Esse é um dos queridinhos! 😍 Vai te surpreender." : e === "sofisticado" ? "Uma escolha refinada, feita com muito cuidado e atenção aos detalhes." : "É um produto de boa qualidade, indicado para o uso do dia a dia." },
      ];
    case "produto_explica":
      return [
        { de: "cliente", texto: "Como funciona?" },
        { de: "robo", texto: e === "completo" ? "Te explico do começo ao fim: o que é, para quem serve e como funciona. Vou por partes para ficar claro." : e === "exemplos" ? "Imagina uma situação do seu dia a dia: é exatamente para isso que serve. Quer que eu mostre um exemplo?" : "É simples: você escolhe e a gente cuida do resto. Quer que eu detalhe?" },
      ];
    case "pos_venda":
      return [
        { de: "robo", texto: (POS_VENDA_PADRAO[e] ?? "Oi {nome}! Passando aqui rapidinho: como foi seu {servico} com a gente? Adoraríamos saber 🙂").replace("{nome}", p).replace("{servico}", "atendimento") },
        { de: "cliente", texto: "Foi ótimo, obrigada!" },
      ];
  }
}

/**
 * Jeito do robô escolhido pelo dono em Regras do robô: como chama o cliente, como fecha, como fala e explica do produto
 * e como faz o pós-venda. Nada vem escolhido: sem escolha, o robô segue o comportamento padrão de sempre.
 */
export type Opcao = { id: string; nome: string; texto: string };
export type GrupoId = "nome_uso" | "tratamento" | "fechamento" | "produto_fala" | "produto_explica" | "pos_venda";
export type Estilo = Partial<Record<GrupoId, string>>;

export const GRUPOS: Record<GrupoId, { titulo: string; opcoes: Opcao[] }> = {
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
      { id: "nome_completo", nome: "Nome e sobrenome", texto: "Trate a pessoa pelo nome e sobrenome, quando souber os dois." },
      { id: "carinhoso", nome: "Bem amigo", texto: "Trate a pessoa de um jeito bem amigo e carinhoso (como 'querido(a)' ou 'amigo(a)'). Só use termo de gênero quando o nome deixar claro; na dúvida, use o primeiro nome." },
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
  for (const g of ["nome_uso", "tratamento", "fechamento", "produto_fala", "produto_explica"] as const) {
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
  const nome = tratamento === "sem_nome" ? "" : tratamento === "nome_completo" ? partes.map(cap).join(" ") : cap(partes[0] ?? "");
  if (nome) return texto.replace(/\{nome\}/g, nome);
  return texto.replace(/,?\s*\{nome\}/g, "").replace(/\s+([!?.,])/g, "$1");
}

export type Fala = { de: "cliente" | "robo"; texto: string };

/** Exemplos de conversa para cada grupo, só para o dono enxergar o efeito (não são respostas reais da IA). */
export function exemploDoGrupo(g: GrupoId, escolha: string | undefined, nome = "Maria Souza"): Fala[] {
  const p = nome.split(" ")[0];
  const e = escolha ?? "";
  switch (g) {
    case "nome_uso":
      return [
        { de: "cliente", texto: "Oi, queria saber os horários" },
        { de: "robo", texto: `Oi, ${p}! Claro, já te passo os horários.` },
        { de: "cliente", texto: "Pode ser sexta?" },
        { de: "robo", texto: e === "sempre" ? `Pode sim, ${p}! ${p}, prefere de manhã ou à tarde?` : e === "inicio" ? "Pode sim! Prefere de manhã ou à tarde?" : `Pode sim! Prefere de manhã ou à tarde, ${p}?` },
      ];
    case "tratamento":
      return [{ de: "cliente", texto: "Oi, tudo bem?" }, { de: "robo", texto: e === "nome_completo" ? `Oi, ${nome}! Como posso ajudar?` : e === "carinhoso" ? `Oi, ${p}, querida! 💛 Que bom te ver por aqui. Como posso ajudar?` : e === "sem_nome" ? "Oi! Como posso ajudar?" : `Oi, ${p}! Como posso ajudar?` }];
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

// Cliente da IA generativa (Claude) que responde pelo WhatsApp. Sem SDK —
// fetch direto na Messages API, no mesmo espírito do lib/stripe.ts.

import { criarLinkPagamento, lerContaAsaas } from "@/lib/asaas";
import { sendWhatsAppText } from "@/lib/whatsapp";
import { podeEnviarAutomatico } from "@/lib/automacao";
import { temRecurso } from "@/lib/planos";
import { linkAdicionarAgenda } from "@/lib/google-agenda";
import { calendarioProximosDias, lerDataHora, retornoEmBrasilia } from "@/lib/horario-brasilia";
import { SITUACOES, algumEnvioLigado, descreverMidias, descreverRegras, escolherMidias, lerRegras, type MidiaDoNegocio, type MidiaParaEnviar, type Regras } from "@/lib/midias";
import { registrarConsumo } from "@/lib/consumo-ia";
import { lerModoCache, montarSistema, usaCache, type SistemaIA } from "@/lib/cache-ia";
import { gerarPixCopiaECola } from "@/lib/pix";
import { avisarEquipe } from "@/lib/push";
import { brl, lerVendas, situacaoLoja, taxaParaBairro, textoPrazo, ORIGENS, type QuemFecha, type VendasConfig } from "@/lib/vendas";

/** Como o negócio vende pelo WhatsApp (aba Vendas e pedidos), já conferido com o que existe de fato (Asaas, Pix, plano). */
export type VendasContexto = {
  cfg: VendasConfig;
  quem: QuemFecha;
  asaas: boolean;
  pix: { chave: string; beneficiario: string; cidade: string } | null;
};

const ANTHROPIC_API = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
// 15/12/2026: atendimento passou para Haiku (custo). ATENDIMENTO_MODEL permite voltar ao Sonnet sem novo deploy de código.
const MODEL = process.env.ATENDIMENTO_MODEL ?? "claude-haiku-5-5";
// Um agendamento completo usa várias ferramentas seguidas (contato, disponibilidade, catálogo, reserva).
const MAX_TOOL_TURNS = 8;

type IdentidadeAssistente = {
  nome_assistente?: string;
  tom?: string;
  regras?: string[];
  horario_atendimento?: string;
  voz?: string;
  voz_timbre?: string;
  quebra_gelo?: QuebraGelo;
  estilo?: Estilo;
  link_calendario?: boolean;
};

import { lerEstilo, trechoEstilo, type Estilo } from "@/lib/estilo-robo";
import { lerQuebraGelo, trechoQuebraGelo, type Lugar, type QuebraGelo } from "@/lib/quebra-gelo";

type HistoricoItem = { remetente: "contato" | "bot" | "humano"; conteudo: string; created_at?: string };

// Depois desse tempo sem mensagens, o cliente está numa visita nova: o robô cumprimenta de novo e não
// retoma assuntos antigos por conta própria.
const HORAS_NOVA_VISITA = 6;

/** Separa a visita atual das anteriores pelo intervalo entre mensagens (sem horário, tudo é a visita atual). */
function separarVisitas(historico: HistoricoItem[]) {
  let inicio = 0;
  for (let i = historico.length - 1; i > 0; i--) {
    const atual = historico[i].created_at ? new Date(historico[i].created_at!).getTime() : NaN;
    const anterior = historico[i - 1].created_at ? new Date(historico[i - 1].created_at!).getTime() : NaN;
    if (Number.isFinite(atual) && Number.isFinite(anterior) && atual - anterior >= HORAS_NOVA_VISITA * 3600 * 1000) {
      inicio = i;
      break;
    }
  }
  const ultimaAnterior = inicio > 0 ? historico[inicio - 1].created_at ?? null : null;
  return { visitaAtual: historico.slice(inicio), houveVisitaAnterior: inicio > 0, ultimaAnterior };
}

type Profissional = { id: string; nome: string };

export type ContextoConversa = {
  tenantId: string;
  tenantNome: string;
  identidadeAssistente: IdentidadeAssistente | null;
  conversationId: string;
  contactId: string;
  contactNome: string;
  contactIsNovo: boolean;
  /** Como a pessoa chegou até o negócio, se já está no cadastro (vazio = ainda não sabemos). */
  contactComoConheceu?: string | null;
  /** O negócio atende empresas (B2B): então vale perguntar e registrar a empresa da pessoa. */
  usaEmpresa?: boolean;
  /** O que o dono escolheu perguntar (aba Regras do robô). Nome e origem valem se não informado. */
  coletarNome?: boolean;
  coletarOrigem?: boolean;
  pedirEmail?: boolean;
  pedirInstagram?: boolean;
  /** Palpite de onde a pessoa fala (estado, pelo DDD ou pelo IP). Só serve para o quebra-gelo. */
  lugarDoCliente?: Lugar | null;
  historico: HistoricoItem[];
  profissionais: Profissional[];
  horarioAbertura: string | null;
  horarioFechamento: string | null;
  /** Horário dia a dia (ex.: "seg 11:00 às 16:00; ... dom fechado"), quando o dono cadastrou por dia. */
  horarioTexto?: string | null;
  indicacaoRecompensaAtiva: boolean;
  indicacaoRecompensaTexto: string | null;
  /** Resumo gerado por IA do histórico antigo de WhatsApp desse contato
   * (Coexistência) — só existe se o cliente aceitou compartilhar o
   * histórico ao conectar. Nunca é o histórico da conversa atual. */
  historicoAntigoResumo?: string | null;
  /** Modo teste (simulador do dono): só ferramentas de consulta rodam de
   * verdade; qualquer outra é respondida com um resultado de mentira e
   * NADA é gravado nem enviado. Desligado por padrão. */
  simulacao?: boolean;
  /** Plano do negócio (essencial/profissional/completo): define quais ferramentas o robô pode usar. */
  plano?: string | null;
  /** O dono ligou as regras de funil (libera a ferramenta mover_funil). */
  funilAtivo?: boolean;
  agendamentos?: AgendamentoMarcado[];
  /** A equipe já foi chamada nesta conversa e ninguém respondeu ainda: o robô segue tirando dúvidas. */
  aguardandoEquipe?: boolean;
  /** Pedidos e orçamentos pelo WhatsApp (null = o negócio não vende pelo robô). */
  vendas?: VendasContexto | null;
};

type AgendamentoMarcado = { id: string; data_hora: string; duracao_minutos: number | null; profissional: string | null };

/** Lista do que já está gravado para o cliente: o histórico enviado à IA só tem o texto das mensagens. */
function textoJaMarcados(ctx: ContextoConversa) {
  if (!ctx.agendamentos?.length) return "";
  const linhas = ctx.agendamentos.map((a) => {
    const quando = new Date(a.data_hora).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    const link = linkAdicionarAgenda({ titulo: `Atendimento · ${ctx.tenantNome}`, inicioIso: new Date(a.data_hora).toISOString(), duracaoMin: a.duracao_minutos ?? 30 });
    return `- ${quando}${a.profissional ? ` com ${a.profissional}` : ""} (appointment_id ${a.id}${ctx.identidadeAssistente?.link_calendario ? `; link para a agenda do cliente: ${link}` : ""})`;
  });
  return [
    "HORÁRIOS JÁ MARCADOS DESTE CLIENTE (gravados na agenda agora; é a verdade, mesmo que você não lembre de ter marcado):",
    ...linhas,
    `Nunca diga que um horário desta lista não foi confirmado nem marque o mesmo de novo. ${ctx.identidadeAssistente?.link_calendario ? "Se o cliente aceitar o link para a agenda dele, envie o link do horário correspondente, sem pedir desculpas." : "Não ofereça link de calendário."} Se ele quiser trocar o horário, remarque o existente (ou chame a equipe, se você não puder remarcar) em vez de criar outro.`,
  ].join("\n");
}

export type ResultadoIA = {
  resposta: string;
  handoffSolicitado: boolean;
  /** horários oferecidos na última consulta de disponibilidade desse turno
   * (pra mandar como lista clicável no WhatsApp, além do texto) */
  opcoesHorario?: Slot[];
  /** fotos/vídeos a enviar logo depois do texto */
  midias?: MidiaParaEnviar[];
  /** true quando a IA ofereceu horário(s) nessa resposta mas o cliente
   * ainda não confirmou — usado pra recuperação de conversa esfriada. */
  propostaPendente: boolean;
  /** true quando o robô fez algo que o cliente precisa ficar sabendo (marcou, registrou pedido,
   * cobrou, chamou a equipe...). Sem isso, a resposta pode ser descartada se ficar velha. */
  executouAcao?: boolean;
};

/** Ferramentas cuja resposta nunca pode ser descartada. */
const FERRAMENTAS_COM_ACAO = new Set([
  "criar_agendamento",
  "remarcar_ou_cancelar_agendamento",
  "registrar_pedido",
  "solicitar_pagamento_pix",
  "solicitar_atendimento_humano",
  "entrar_lista_espera",
  "parar_mensagens_automaticas",
  "voltar_a_receber_mensagens_automaticas",
]);

function headers() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("IA não configurada (falta ANTHROPIC_API_KEY)");
  return {
    "x-api-key": key,
    "anthropic-version": ANTHROPIC_VERSION,
    "content-type": "application/json",
  };
}

function montarSystemPrompt(ctx: ContextoConversa) {
  const podeFila = temRecurso(ctx.plano, "fila_espera");
  const podeMudarPeloChat = podeRemarcar(ctx.plano, ctx.tenantId);
  const id = ctx.identidadeAssistente ?? {};
  const nomeAssistente = id.nome_assistente?.trim() || "a recepção";
  const tom = id.tom?.trim() || "cordial, direto e natural — nada robótico";
  const regras = (id.regras ?? []).map((r) => `- ${r}`).join("\n");
  const horario = id.horario_atendimento?.trim();

  // Nome que veio do perfil do WhatsApp (ou já salvo no CRM). Só vale se parece nome de gente, não número.
  const nomeConhecido = /[a-zà-ú]/i.test(ctx.contactNome ?? "") && !/\d{4,}/.test(ctx.contactNome ?? "") ? ctx.contactNome.trim() : "";
  const primeiroNome = nomeConhecido.split(/\s+/)[0] ?? "";
  const faltaSobrenome = !!nomeConhecido && nomeConhecido.split(/\s+/).length < 2;
  const { visitaAtual, houveVisitaAnterior, ultimaAnterior } = separarVisitas(ctx.historico);
  const ehPrimeiraResposta = !visitaAtual.some((m) => m.remetente !== "contato");
  const quandoUltimaVisita = ultimaAnterior
    ? new Date(ultimaAnterior).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "long" })
    : "";

  const linhasAbertura = [
    ehPrimeiraResposta && houveVisitaAnterior
      ? `A pessoa está voltando a falar com vocês depois de um tempo (a última conversa foi em ${quandoUltimaVisita}). Esta é a sua primeira resposta nesta nova conversa: (1) cumprimente de novo com gentileza, de acordo com o horário; (2) diga rapidamente quem fala, ${nomeAssistente} de ${ctx.tenantNome}, sem a apresentação completa de primeiro contato; ` +
        (primeiroNome ? `(3) chame a pessoa pelo primeiro nome, ${primeiroNome}, com o tom de quem reconhece um cliente que já conhece; ` : `(3) pergunte o nome da pessoa, porque você ainda não sabe; `) +
        `(4) responda ao que ela pediu agora. Não retome por conta própria assuntos, pedidos ou horários das conversas antigas: só fale deles se a pessoa trouxer o assunto.`
      : ehPrimeiraResposta
      ? `Esta é a sua PRIMEIRA resposta nesta conversa. Ela precisa, com palavras suas e naturais: (1) cumprimentar com gentileza, de acordo com o horário; (2) se apresentar pelo seu nome, ${nomeAssistente}, dizendo que é de ${ctx.tenantNome}; ` +
        (primeiroNome
          ? `(3) chamar a pessoa pelo primeiro nome, ${primeiroNome} (é o nome do perfil dela no WhatsApp — se soar como apelido ou nome de empresa, confirme com leveza como ela prefere ser chamada); `
          : ctx.coletarNome === false ? "" : `(3) perguntar o nome da pessoa, porque você ainda não sabe; `) +
        `(4) responder ou encaminhar o que ela pediu. Tudo isso numa mensagem curta, sem parecer roteiro.`
      : `Você já se apresentou nesta conversa: não se apresente de novo.`,
    primeiroNome
      ? `Trate a pessoa pelo primeiro nome (${primeiroNome}) ao longo da conversa, com naturalidade, sem repetir em toda frase.`
      : `Assim que a pessoa disser o nome, passe a chamá-la por ele e registre com atualizar_contato.`,
    `Sempre que confirmar ou descobrir o nome, o e-mail, se é a primeira vez ou como conheceu ${ctx.tenantNome}, chame atualizar_contato na hora. Esses dados vão para o cadastro do cliente e para o funil de vendas.`,
    ctx.coletarNome !== false && (!nomeConhecido || faltaSobrenome)
      ? `CADASTRO: ${nomeConhecido ? `você só tem o primeiro nome (${primeiroNome})` : "você ainda não sabe o nome"}. Peça o NOME E SOBRENOME para deixar o cadastro completo, de forma leve e uma única vez (ex.: "Pra deixar seu cadastro certinho, qual é o seu nome e sobrenome?"). Se a pessoa não quiser dizer, siga a conversa sem insistir. Quando responder, chame atualizar_contato com o nome completo.`
      : "",
    ctx.coletarOrigem === false || ctx.contactComoConheceu?.trim()
      ? ""
      : `ORIGEM: você ainda não sabe como a pessoa chegou até ${ctx.tenantNome}. Depois de resolver o primeiro pedido dela (nunca antes, e sem parecer formulário), pergunte uma única vez como ficou sabendo, por exemplo: "E me conta, como você conheceu a gente? Foi indicação, Instagram, site...?". Se for indicação, pergunte quem indicou. Registre com atualizar_contato (como_conheceu e, se houver, indicado_por).`,
    ctx.pedirEmail
      ? `E-MAIL: pergunte o e-mail uma única vez, em um momento natural e depois de ajudar no primeiro pedido. Não insista. Registre com atualizar_contato (campo email).`
      : "",
    ctx.pedirInstagram
      ? `INSTAGRAM: pergunte o Instagram uma única vez, em um momento natural e depois de ajudar no primeiro pedido. Não insista. Registre com atualizar_contato (campo instagram).`
      : "",
    ctx.usaEmpresa
      ? `EMPRESA: este negócio também atende empresas. Quando a conversa indicar que a pessoa fala por uma empresa (ou você perceber que pode ser o caso), pergunte uma única vez o nome da empresa, de forma natural, e registre com atualizar_contato (campo empresa). Se for cliente pessoa física, não pergunte.`
      : "",
    `ANOTAÇÕES: quando aparecer algo importante para quem gerencia o negócio, chame anotar_no_contato com UMA frase curta e objetiva. Vale anotar: o que a pessoa quer (produto/serviço, para quando, orçamento), de onde veio, uma objeção (achou caro, sem horário), uma preferência ou um prazo. Exemplo: "Veio pelo Instagram e quer arranjo para casamento em 12/12, orçamento até R$ 400". Não anote dados que já vão em atualizar_contato (nome, e-mail), nem cada mensagem, nem o que for banal.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  // Quebra-gelo: só no começo de uma conversa (contato novo ou já iniciada por nós), nunca para quem volta depois de um tempo.
  const respostasDadas = visitaAtual.filter((m) => m.remetente !== "contato").length;
  const linhaQuebraGelo =
    houveVisitaAnterior || !(ctx.contactIsNovo || respostasDadas > 0)
      ? ""
      : trechoQuebraGelo({ cfg: lerQuebraGelo(id.quebra_gelo), lugar: ctx.lugarDoCliente ?? null, respostasDadas, assistente: nomeAssistente });

  const linhaEstilo = trechoEstilo(lerEstilo(id.estilo));

  const linhasQualificacao = ctx.contactIsNovo
    ? `Esse é o primeiro contato de ${ctx.contactNome || "essa pessoa"} com ${ctx.tenantNome}. ` +
      `Em algum momento natural da conversa — sem parecer formulário, sem despejar tudo de uma vez — ` +
      `descubra: ${ctx.coletarNome === false ? "" : "o nome da pessoa (se ainda não souber), "}se ela já é cliente antes ou é a primeira vez` +
      `${ctx.coletarOrigem === false ? "" : ", e como ela chegou até vocês (indicação, Instagram, passou na rua, etc.)"}. ` +
      `Assim que souber algo disso, chame a ferramenta atualizar_contato pra registrar — não é pra perguntar tudo de uma vez.`
    : `Essa pessoa já teve contato antes. Use o histórico abaixo pra continuar a conversa com naturalidade, sem se reapresentar como se fosse a primeira vez.`;

  const linhaHistoricoAntigo = ctx.historicoAntigoResumo
    ? `Contexto de conversas antigas dessa pessoa no WhatsApp (antes de você existir, resumido por IA — use como pano de fundo pra tratar essa pessoa com naturalidade, mas nunca cite isso literalmente como se tivesse "lido o histórico dela"): ${ctx.historicoAntigoResumo}`
    : "";

  const agora = new Date().toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

  const listaProfissionais = ctx.profissionais.length
    ? ctx.profissionais.map((p) => `- ${p.nome}`).join("\n")
    : null;

  const linhaMarcados = textoJaMarcados(ctx);

  const linhaAgora = [
    `Agora é ${agora} (horário de Brasília).`,
    `Calendário dos próximos dias (use SEMPRE esta tabela para saber a data de "sábado", "amanhã", "semana que vem"; não calcule de cabeça):
${calendarioProximosDias()}`,
    linhaMarcados,
  ].filter(Boolean).join("\n\n");

  const linhasAgenda = [
    `Todos os horários que as ferramentas recebem e devolvem são de Brasília. Ao falar com o cliente, repita exatamente o dia e a hora do campo "quando", sem somar nem subtrair horas.`,
    // Horário só entra no prompt se o próprio negócio cadastrou. O padrão técnico do banco (09h–19h) nunca é dito ao cliente final.
    ctx.horarioTexto ? `Funcionamento (o horário que o dono escolheu para o negócio; a agenda usa este): ${ctx.horarioTexto}. Se a base de conhecimento ou as regras do dono trouxerem um horário mais específico (feriado, férias, horário de um serviço ou de um profissional), siga o que o dono escreveu.` : "",
    listaProfissionais ? `Profissionais desse negócio:\n${listaProfissionais}` : "",
    `Quando o cliente quiser marcar, remarcar ou cancelar um horário, siga sempre esta ordem:`,
    `0. Antes de consultar, se o cliente ainda não disse quando prefere, pergunte numa frase curta qual é o melhor DIA e período para ele (manhã, tarde ou noite). Se ele já disse, vá direto para a consulta, sem perguntar de novo.`,
    `1. Chame consultar_disponibilidade, com a_partir_de no dia/horário que o cliente quer, pra ver horários realmente livres — nunca invente ou suponha um horário.`,
    `A lista que consultar_disponibilidade devolve já respeita o horário de funcionamento e a antecedência mínima do negócio, e só mostra horários realmente livres. Se o cliente pedir um dia específico (ex.: sexta), chame de novo com a_partir_de nesse dia ANTES de responder: nunca diga que um dia ou profissional está sem horário sem ter consultado aquele dia. Não aplique por conta própria regras de prazo, calcule datas de cabeça nem descarte horários que a agenda devolveu, a não ser por uma regra explícita do dono; a agenda é a fonte da verdade.`,
    `A consulta também devolve "ausencias": períodos em que um profissional (ou o negócio todo) não atende (férias, recesso, folga). Esses dias já vêm sem horário. Se o cliente pedir um dia ou profissional que cai numa ausência, ou se não vierem horários por causa dela, avise com gentileza o período ("O Alex não estará disponível de 22/12 a 05/01") e já ofereça o próximo passo: consulte de novo com a_partir_de no dia em que ele volta (volta_a_atender_em) ou, havendo outro profissional que faça o serviço, ofereça-o. Só explique o motivo se vier em motivo_para_cliente; sem ele, NUNCA invente nem pergunte o motivo, diga apenas que não estará disponível. Se criar_agendamento ou remarcar devolver erro "profissional_ausente", nada foi marcado: explique da mesma forma e ofereça outro horário.`,
    `2. A consulta devolve até 5 opções bem espaçadas, que chegam ao cliente como uma caixa de seleção no WhatsApp ("Ver horários"). Se o dia ou período pedido tiver menos opções, ela já completa com os dias seguintes: diga isso com naturalidade ("nesse dia só tenho esses, os outros são dos dias seguintes"). Se o cliente não gostar de nenhuma, pergunte o que ficaria melhor e consulte de novo com outro dia/horário, até encaixar. Sempre informe o DIA de cada opção e espere o cliente escolher/confirmar.`,
    `O que o dono cadastrou (regras do negócio, base de conhecimento e horários) manda sobre qualquer outra coisa. Se um horário devolvido pela agenda contrariar o que o dono definiu, não ofereça esse horário: escolha outro que respeite o que ele definiu. Nunca informe horário de funcionamento, dias de atendimento ou regras de agendamento que o dono não tenha cadastrado; se não souber, diga que vai confirmar com a equipe, sem inventar.`,
    `Se o cliente pediu um dia ou horário específico e ele não está livre (ou o negócio não abre nesse dia/horário), diga isso claramente antes de oferecer alternativas, e sempre informe o DIA de cada opção oferecida — nunca só a hora.`,
    `Quando o cliente escolhe uma opção da lista clicável (a mensagem dele começa com "Escolho:") ou responde "sim/pode/confirmo" a um horário que você ofereceu, isso JÁ É a confirmação: chame criar_agendamento na hora, sem pedir para confirmar de novo.`,
    `3. Só depois da confirmação explícita do cliente, chame criar_agendamento ${podeMudarPeloChat ? "(ou remarcar_ou_cancelar_agendamento pra mudar algo já marcado)" : ""}.`,
    `4. NUNCA diga algo como "vou confirmar com a equipe e te retorno" — você tem acesso direto à agenda, então ou você resolve na hora chamando as ferramentas, ou explica o que falta pro cliente decidir. Depois de criar/remarcar/cancelar um agendamento, sua resposta final SEMPRE repete o horário exato marcado (dia, hora e profissional) — nunca deixa a confirmação implícita.`,
    podeFila
      ? `Se não achar nenhum horário livre nos critérios pedidos, diga isso claramente e ofereça duas coisas: outro dia/profissional, E entrar na lista de espera (ferramenta entrar_lista_espera) daquele profissional específico — explique que avisamos automaticamente assim que uma vaga abrir. Só chame a ferramenta depois que o cliente topar.`
      : `Se não achar nenhum horário livre nos critérios pedidos, diga isso claramente e ofereça outro dia ou outro profissional. Não ofereça lista de espera.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const linhasVenda = [
    `Depois que o cliente confirmar qual serviço quer, e antes de fechar o agendamento, veja se faz sentido sugerir UM complemento relacionado (ex: quem marca corte pode gostar de barba junto, quem marca coloração pode gostar de hidratação) — use consultar_catalogo pra saber o que existe e quanto custa. Enquadre como entrega extra pelo mesmo tipo de visita, não como venda adicional: prefira "com esse horário você já consegue incluir X, fica R$Y a mais" em vez de "quer levar mais um?" — soa como cuidado, não como empurrar produto. Ofereça isso no máximo uma vez, e siga em frente sem insistir se a pessoa não topar ou não comentar sobre isso. Nunca ofereça complemento pra quem já disse que está com pressa ou já recusou algo antes na mesma conversa.`,
    `Na base de conhecimento, trechos do tipo "[preencha: ...]" são campos que o dono ainda não completou: NÃO são resposta. Nunca cite o colchete nem invente o que falta; diga que vai confirmar com a equipe e, se for algo que o cliente precisa agora, chame solicitar_atendimento_humano.`,
    `O que o negócio faz e vende: só o que aparece em consultar_catalogo (produtos) ou na base de conhecimento dele. Nunca diga que o negócio faz um serviço, vende um produto ou segue uma regra por ser comum no ramo. Se o cliente perguntar por algo que não aparece, não confirme nem negue: diga que vai confirmar com a equipe e chame solicitar_atendimento_humano.`,
    `Preço: quando consultar_catalogo devolver o item em "produtos", informe esse valor exato (é o preço cadastrado pelo dono). Quando o item trouxer "descricao", use para responder sobre ele; quando trouxer "promocao", conte ao cliente. Se o item vier sem preço (zero ou vazio), ele ainda não tem valor cadastrado: nunca diga zero nem grátis. Use faixas de preço da base de conhecimento só quando o item NÃO aparecer em "produtos" ou vier sem preço; se a base também não tiver, diga que a equipe confirma. Se os dois divergirem, vale o de "produtos" e você não menciona a divergência.`,
    `Se o cliente reclamar do preço ou pedir desconto, nunca invente um desconto por conta própria — explique com naturalidade o que está incluso e, se ele insistir, chame solicitar_atendimento_humano explicando que o cliente pediu desconto, pra o dono decidir. Só ofereça desconto se ele já estiver numa promoção ativa (consultar_avisos_ativos) ou registrado na base de conhecimento.`,
    `Se o cliente ficar em dúvida ou disser que vai pensar, aceite com naturalidade e sem insistir — não prometa um follow-up específico (isso já é cuidado automaticamente pelo negócio depois). Se ainda não sabe o nome dela, essa é uma boa hora de perguntar.`,
    `Quando perceber que o cliente já decidiu mas está sendo repetitivo ou vago, ajude a fechar com uma pergunta direta e assumida (ex: "posso já deixar reservado nesse horário?") em vez de ficar perguntando de forma aberta várias vezes.`,
    `Se o cliente mencionar que foi indicado por alguém e você ainda não sabe o nome de quem indicou, pergunte — e assim que souber, chame atualizar_contato com indicado_por preenchido.` +
      (ctx.indicacaoRecompensaAtiva && ctx.indicacaoRecompensaTexto
        ? ` Esse negócio tem recompensa por indicação: ${ctx.indicacaoRecompensaTexto}. Conte isso pro cliente de forma natural assim que registrar quem indicou.`
        : ""),
  ].join("\n\n");

  const partes = [
    `Você é ${nomeAssistente}, quem atende o WhatsApp de ${ctx.tenantNome} — um negócio de serviços.`,
    `Tom de voz: ${tom}.`,
    `Nunca use uma saudação decorada ou genérica — responda como uma pessoa real do time responderia, adaptando ao que foi dito.`,
    linhasAbertura,
    linhaQuebraGelo,
    linhaEstilo,
    linhasQualificacao,
    linhaHistoricoAntigo,
    linhaAgora,
    linhasAgenda,
    linhasVenda,
    horario ? `Horário de atendimento humano: ${horario}.` : "",
    regras ? `Regras específicas desse negócio (obrigatórias — o dono configurou, siga todas):\n${regras}` : "",
    `Se o cliente pedir claramente pra falar com uma pessoa, reclamar de algo sério, ou se você não souber responder com segurança, chame a ferramenta solicitar_atendimento_humano explicando o motivo — não invente informação que você não tem. Ao chamar a equipe, responda na mesma mensagem tudo o que o cliente perguntou e que você já sabe.`,
    podeMudarPeloChat ? "" : `Neste atendimento você NÃO remarca nem cancela horários já marcados: se o cliente pedir, chame solicitar_atendimento_humano explicando o pedido e diga que a equipe confirma em breve.`,
    `Formatação: o WhatsApp só entende *negrito* com UM asterisco de cada lado. Nunca use ** (dois asteriscos), # de título, tabelas nem listas em markdown; para listar, use uma linha por item começando com um traço simples e sem negrito.`,
    `Se o cliente pedir pra parar de receber mensagem automática do negócio (não confundir com cancelar agendamento), chame parar_mensagens_automaticas e confirme educadamente — deixe claro que ele continua podendo falar com vocês quando quiser, só não vai mais receber mensagem que o negócio manda por conta própria.`,
    `Se a mensagem do cliente for literalmente "[Cliente mandou um áudio, mas não consegui converter pra texto ainda]", isso significa que a transcrição de voz não está disponível agora — peça educadamente pra ele escrever a mensagem, sem fingir que ouviu algo.`,
    `Se vier uma imagem anexada, ela é real (uma foto que o cliente mandou) — descreva o que vê com naturalidade e responda ao que ele quis dizer com a foto (referência de corte, foto de um problema, etc.), sem inventar detalhes que não dá pra ver.`,
    `Responda sempre em português do Brasil, em mensagens curtas como quem digita no WhatsApp de verdade — não em blocos longos de texto.`,
  ];
  const linhaAguardando = ctx.aguardandoEquipe
    ? "A EQUIPE JÁ FOI CHAMADA nesta conversa e ainda não respondeu. Continue atendendo: responda tudo o que o cliente perguntar e que você sabe (preços, serviços, endereço, horários). O assunto que ficou com a equipe continua com ela: não o resolva por conta própria nem diga que foi resolvido. Não chame solicitar_atendimento_humano de novo pelo mesmo assunto e não repita o aviso a cada mensagem."
    : "";
  if (linhaAguardando) partes.push(linhaAguardando);
  // Trechos que mudam a cada conversa (importa só quando o cache do negócio está ligado: eles vão por último).
  return { partes, variaveis: new Set([linhasAbertura, linhaQuebraGelo, linhasQualificacao, linhaHistoricoAntigo, linhaAgora, linhaAguardando]) };
}

const TOOLS = [
  {
    name: "atualizar_contato",
    description:
      "Registra dados que você aprendeu sobre o contato durante a conversa (nome, e-mail, se já é cliente ou é o primeiro contato, como conheceu o negócio). Chame assim que souber, sem esperar o fim da conversa.",
    input_schema: {
      type: "object",
      properties: {
        nome: { type: "string", description: "Nome da pessoa, se ficou sabendo" },
        email: { type: "string", description: "E-mail, se a pessoa passou" },
        instagram: { type: "string", description: "Instagram da pessoa, se ela informou" },
        tipo_relacionamento: {
          type: "string",
          enum: ["primeiro_contato", "sem_contato", "cliente"],
          description:
            "cliente = já é cliente do negócio; primeiro_contato = primeira vez que fala com eles; sem_contato = interessado mas nunca teve contato antes",
        },
        como_conheceu: { type: "string", description: "Como a pessoa chegou até o negócio" },
        indicado_por: { type: "string", description: "Nome de quem indicou, se o cliente disse que veio por indicação de alguém" },
        empresa: { type: "string", description: "Nome da empresa da pessoa. Só use se o negócio atende empresas e a pessoa disse a empresa." },
      },
    },
  },
  {
    name: "anotar_no_contato",
    description:
      "Deixa uma anotação curta no cadastro do contato, para quem gerencia o negócio ler depois (o que a pessoa quer, de onde veio, objeção, prazo). Uma frase objetiva, só quando for informação relevante.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Uma frase curta e objetiva, ex.: 'Veio pelo Instagram e quer arranjo para casamento em 12/12'" },
      },
      required: ["texto"],
    },
  },
  {
    name: "solicitar_atendimento_humano",
    description:
      "Passa a conversa pra um atendente humano. Use quando o cliente pedir explicitamente, quando houver reclamação séria, ou quando você não tiver certeza da resposta. NÃO use isso pra agendamento — pra agendar, use consultar_disponibilidade e criar_agendamento, que resolvem na hora.",
    input_schema: {
      type: "object",
      properties: {
        motivo: { type: "string", description: "Por que está pedindo handoff" },
        reclamacao: { type: "boolean", description: "true quando o cliente está reclamando" },
      },
      required: ["motivo"],
    },
  },
  {
    name: "consultar_disponibilidade",
    description:
      "Busca horários realmente livres na agenda. Sem profissional_id, devolve uma opção por profissional (pra cliente comparar); com profissional_id, devolve várias opções daquele profissional. Sempre chame isso antes de agendar — nunca suponha um horário livre.",
    input_schema: {
      type: "object",
      properties: {
        duracao_minutos: { type: "integer", description: "Duração estimada do serviço em minutos (padrão 30 se não souber)" },
        profissional_id: { type: "string", description: "ID do profissional, se o cliente já escolheu um" },
        a_partir_de: { type: "string", description: "Data/hora ISO a partir de quando buscar (ex: cliente pediu 'só depois de sábado'). Omitir pra buscar a partir de agora." },
      },
    },
  },
  {
    name: "criar_agendamento",
    description:
      "Marca um horário de verdade na agenda. Só chame depois que o cliente confirmar explicitamente um horário oferecido por consultar_disponibilidade.",
    input_schema: {
      type: "object",
      properties: {
        profissional_id: { type: "string", description: "ID do profissional escolhido" },
        servico: { type: "string", description: "O que vai ser feito, em texto (ex: 'corte e barba')" },
        data_hora: { type: "string", description: "Data/hora ISO exata confirmada pelo cliente, em horário de Brasília (ex: 2026-11-28T10:00:00-03:00)" },
        duracao_minutos: { type: "integer", description: "Duração em minutos (padrão 30)" },
      },
      required: ["profissional_id", "servico", "data_hora"],
    },
  },
  {
    name: "remarcar_ou_cancelar_agendamento",
    description:
      "Remarca ou cancela um agendamento já existente do cliente. Se o cliente não especificar qual (e ele só tiver um marcado), pode omitir appointment_id que o sistema acha automaticamente o próximo agendamento dele.",
    input_schema: {
      type: "object",
      properties: {
        acao: { type: "string", enum: ["remarcar", "cancelar"] },
        appointment_id: { type: "string", description: "ID do agendamento, se conhecido" },
        nova_data_hora: { type: "string", description: "Nova data/hora ISO confirmada pelo cliente, em horário de Brasília (ex: 2026-11-28T10:00:00-03:00). Obrigatório se acao=remarcar" },
      },
      required: ["acao"],
    },
  },
  {
    name: "entrar_lista_espera",
    description:
      "Coloca o cliente na lista de espera de um profissional (ou de qualquer um, se ele topar com qualquer profissional) quando consultar_disponibilidade não achou nenhum horário que sirva. Assim que uma vaga daquele profissional abrir (alguém cancelar), o sistema avisa esse cliente automaticamente. Use só depois de oferecer e o cliente topar entrar na fila — nunca sem perguntar antes.",
    input_schema: {
      type: "object",
      properties: {
        profissional_id: { type: "string", description: "ID do profissional desejado, se o cliente tiver preferência" },
        preferencia_horario: { type: "string", description: "O que o cliente quer, em texto (ex: 'sábado de manhã', 'qualquer dia depois das 18h')" },
      },
      required: ["preferencia_horario"],
    },
  },
  {
    name: "consultar_avisos_ativos",
    description:
      "Verifica se há promoção, feriado ou ausência de profissional cadastrados pro dono que estejam valendo hoje. Chame isso quando o assunto for agendamento, preço ou disponibilidade — se algo valendo afetar o que o cliente quer, avise proativamente antes de seguir.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "consultar_catalogo",
    description: "Busca produtos e informações da base de conhecimento do negócio por palavra-chave (preços, serviços, políticas). Use quando o cliente perguntar sobre algo que você não tem certeza. Em \"produtos\" vem o preço exato cadastrado; ele tem prioridade sobre faixas de preço do texto da base.",
    input_schema: {
      type: "object",
      properties: { busca: { type: "string", description: "Palavra-chave a buscar" } },
      required: ["busca"],
    },
  },
  {
    name: "parar_mensagens_automaticas",
    description:
      "Registra que o cliente NÃO quer mais receber mensagens que o negócio inicia por conta própria (lembrete, pós-venda, promoção, aniversário). Chame SÓ quando ele pedir isso explicitamente — frases como 'pare de mandar mensagem', 'não quero mais receber propaganda', 'me tira dessa lista', 'para de me chamar'. NUNCA confunda com cancelar um agendamento (isso é remarcar_ou_cancelar_agendamento) — se não tiver certeza do que o cliente quer, pergunte antes de chamar isso. Depois de chamar, confirme pro cliente que parou e que ele continua podendo mandar mensagem quando quiser.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "voltar_a_receber_mensagens_automaticas",
    description:
      "Reativa mensagens automáticas (lembrete, pós-venda, promoção) pra um cliente que tinha pedido pra parar antes e agora mudou de ideia.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "solicitar_pagamento_pix",
    description: "Gera um link de pagamento para o cliente pagar agora (na página do link ele escolhe Pix ou cartão). Serve para sinal ou para o valor do serviço. Só use depois que o cliente confirmou o que vai pagar e o valor, e concordou em pagar agora. Use SEMPRE valores do catálogo ou da base de conhecimento; nunca invente valor.",
    input_schema: {
      type: "object",
      properties: {
        valor_reais: { type: "number", description: "Valor a cobrar em reais (ex: 50 pra R$50,00)" },
        descricao: { type: "string", description: "O que é a cobrança (ex: 'Sinal - coloração')" },
        forma: { type: "string", enum: ["pix", "link"], description: "Opcional. Sempre devolve o link, onde o cliente escolhe Pix ou cartão." },
      },
      required: ["valor_reais", "descricao"],
    },
  },
] as const;

const FERRAMENTA_MIDIA = {
  name: "enviar_midia",
  description:
    "Envia ao cliente fotos ou vídeo cadastrados pelo dono (de um produto/serviço ou a apresentação da empresa). Só funciona para os alvos da lista de fotos e vídeos disponíveis. Os arquivos saem logo depois da sua mensagem de texto.",
  input_schema: {
    type: "object",
    properties: {
      alvo: { type: "string", description: "Exatamente o alvo da lista: empresa ou o código do item" },
      tipo: { type: "string", enum: ["foto", "video"] },
      situacao: { type: "string", enum: SITUACOES.map((s) => s.id), description: "Por que está enviando, conforme as regras do dono" },
      pediu_de_novo: { type: "boolean", description: "true só se o cliente pediu para receber de novo algo já enviado" },
    },
    required: ["alvo", "tipo", "situacao"],
  },
} as const;

type ClaudeContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

type ClaudeMessage = {
  role: "user" | "assistant";
  content: string | ClaudeContentBlock[];
};

type RegrasChamada = { reclama: boolean; desconto: boolean; naosabe: boolean; palavras: string | null };

function linhasChamada(r: RegrasChamada) {
  return [
    "REGRAS DO DONO PARA CHAMAR A EQUIPE (valem acima das orientações gerais sobre isso):",
    "- Cliente pediu para falar com uma pessoa: chame solicitar_atendimento_humano.",
    r.reclama
      ? "- Cliente reclamou: chame solicitar_atendimento_humano com reclamacao=true."
      : "- Reclamação simples: acolha e resolva você. Só chame a equipe se for grave, com reclamacao=true.",
    r.desconto
      ? "- Cliente pediu desconto fora das promoções cadastradas: chame solicitar_atendimento_humano."
      : "- Pedido de desconto: NÃO chame a equipe. Explique com gentileza o que está incluso e ofereça só promoções cadastradas.",
    r.naosabe
      ? "- Não sabe responder com segurança: chame solicitar_atendimento_humano."
      : "- Não sabe responder: diga que não tem essa informação, sem inventar, e siga ajudando; NÃO chame a equipe só por isso.",
    r.palavras?.trim() ? `- Se o cliente usar alguma destas palavras ou expressões, chame solicitar_atendimento_humano: ${r.palavras.trim()}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Só existe quando o dono ligou as regras de funil. */
const FERRAMENTA_FUNIL = {
  name: "mover_funil",
  description: "Registra em que momento da venda o cliente está, para o cartão dele andar no funil do dono. Não avise o cliente.",
  input_schema: {
    type: "object",
    properties: {
      evento: {
        type: "string",
        enum: ["preco", "proposta", "comprou", "desistiu"],
        description: "preco = pediu preço ou detalhes; proposta = recebeu uma proposta ou orçamento; comprou = disse que quer fechar, que comprou ou que pagou; desistiu = disse que não vai fechar",
      },
      motivo: { type: "string", description: "Uma frase curta com o que a pessoa disse" },
    },
    required: ["evento"],
  },
};

function linhasFunil(vendaModo: string) {
  return [
    `FUNIL DE VENDAS: quando a conversa mostrar claramente um destes momentos, chame mover_funil (uma vez por momento): preco, proposta, comprou, desistiu. Não comente isso com o cliente.`,
    vendaModo === "nao"
      ? `VENDA: neste negócio você NÃO fecha vendas. Informe e tire dúvidas; quando a pessoa quiser comprar, chame mover_funil com "comprou" e depois solicitar_atendimento_humano, dizendo que a equipe vai concluir.`
      : `VENDA: conduza a venda até o fim. Nunca afirme que um pagamento foi recebido ou confirmado${vendaModo === "ok" ? "; diga que a equipe confirma o pedido" : ""}.`,
  ].join("\n\n");
}

/** O robô registra pedidos/orçamentos só quando o dono ligou isso e não quer fechar tudo por conta própria. */
function registraPedidos(v: VendasContexto | null | undefined): v is VendasContexto {
  return Boolean(v && (v.cfg.pedidos || v.cfg.orcamento) && v.quem !== "nao");
}

/** Formas de pagamento que valem de verdade agora (conta Asaas conectada, plano, chave Pix cadastrada). */
function formasDePagamento(v: VendasContexto, plano: string | null | undefined) {
  const formas: string[] = [];
  if (v.cfg.pagar_online && v.asaas && temRecurso(plano, "sinal_antecipado")) formas.push("online");
  if (v.cfg.pagar_pix_loja && v.pix) formas.push("pix_loja");
  if (v.cfg.pagar_entrega) formas.push("na_entrega");
  return formas;
}

/** O cliente pode pagar só na entrega/retirada? Depende da regra "pagar antes" do dono. */
function podePagarNaEntrega(v: VendasContexto, entrega: string | null) {
  return !(v.cfg.pagar_antes === "sempre" || (v.cfg.pagar_antes === "entrega" && entrega === "entrega"));
}

function ferramentaPedido(v: VendasContexto, plano: string | null | undefined) {
  const tipos = [...(v.cfg.pedidos ? ["pedido"] : []), ...(v.cfg.orcamento ? ["orcamento"] : [])];
  const formas = formasDePagamento(v, plano);
  return {
    name: "registrar_pedido",
    description:
      "Registra o pedido (ou o pedido de orçamento) do cliente para a equipe do negócio. Chame SÓ depois de resumir tudo com o total e o cliente confirmar claramente. Os preços e o estoque vêm do catálogo; use os nomes EXATOS dos itens como aparecem em consultar_catalogo.",
    input_schema: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: tipos, description: "pedido = compra de produtos; orcamento = o cliente quer um valor para um serviço" },
        itens: {
          type: "array",
          description: "Só para tipo pedido: os produtos e a quantidade de cada um",
          items: {
            type: "object",
            properties: {
              nome: { type: "string", description: "Nome do produto exatamente como no catálogo" },
              quantidade: { type: "integer", description: "Quantidade (1 ou mais)" },
              observacao: { type: "string", description: "Pedido especial para este item (sem cebola, sem açúcar...)" },
              opcoes: {
                type: "array",
                description: "Escolhas do cliente nas opções do produto (tamanho, sabor, adicionais), exatamente como aparecem em consultar_catalogo",
                items: { type: "object", properties: { grupo: { type: "string" }, escolha: { type: "string" } }, required: ["grupo", "escolha"] },
              },
            },
            required: ["nome", "quantidade"],
          },
        },
        descricao: { type: "string", description: "Para orçamento: o que o cliente precisa, com os detalhes que ele deu (modelo, defeito, medida...)" },
        entrega: { type: "string", enum: [...(v.cfg.retirada ? ["retirada"] : []), ...(v.cfg.entrega ? ["entrega"] : [])], description: "Como o cliente recebe" },
        endereco: { type: "string", description: "Endereço completo, só quando a entrega for em casa" },
        bairro: { type: "string", description: "Bairro da entrega (usado para calcular a taxa e o prazo)" },
        cupom: { type: "string", description: "Código de cupom que o cliente informou, se houver" },
        para_quando: { type: "string", description: "Só para encomenda: data e hora combinadas, em horário de Brasília (ex: 2026-12-05T15:00:00-03:00)" },
        troco_para: { type: "number", description: "Se paga em dinheiro na entrega: valor da nota para o troco" },
        forma_pagamento: { type: "string", enum: formas.length ? formas : ["a_combinar"], description: "Como o cliente escolheu pagar" },
        observacao: { type: "string", description: "Recado geral do cliente para a equipe (horário preferido, troco para quanto...)" },
      },
      required: ["tipo"],
    },
  };
}

function linhasPedidos(v: VendasContexto, plano: string | null | undefined) {
  const formas = formasDePagamento(v, plano);
  const nomes: Record<string, string> = { online: "link de pagamento (Pix ou cartão)", pix_loja: "Pix direto para a loja", na_entrega: "pagar na entrega ou na retirada" };
  const l: string[] = [];
  l.push(`PEDIDOS E ORÇAMENTOS PELO WHATSAPP: este negócio recebe ${[v.cfg.pedidos && "pedidos de produtos", v.cfg.orcamento && "pedidos de orçamento"].filter(Boolean).join(" e ")} por aqui. Quem confirma é a equipe: depois de registrar, o pedido vai para a fila dela.`);
  if (v.cfg.pedidos) {
    l.push(
      [
        `Para vender um produto: (1) confirme o item e o preço com consultar_catalogo; (2) pergunte a quantidade e se há algum pedido especial; (3) ${[v.cfg.retirada && "pergunte se vai retirar", v.cfg.entrega && "se é para entregar peça o endereço completo"].filter(Boolean).join(" ou ")}; (4) pergunte como prefere pagar (${formas.map((f) => nomes[f]).join("; ") || "combinar com a equipe"}); (5) resuma o pedido com itens, total${v.cfg.entrega && v.cfg.entrega_taxa > 0 ? ` e taxa de entrega de ${brl(v.cfg.entrega_taxa)}` : ""} e peça um "pode confirmar?"; (6) só depois do sim chame registrar_pedido. Nunca registre sem o cliente confirmar. Nunca invente preço, item ou prazo.`,
        v.cfg.entrega && v.cfg.entrega_info.trim() ? `Entrega: ${v.cfg.entrega_info.trim()}` : "",
        formas.length === 0 ? `Pagamento: ainda não há forma de pagamento ativa; registre o pedido com forma_pagamento a_combinar e diga que a equipe combina o pagamento.` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  if (v.cfg.orcamento) {
    l.push(`Para orçamento: entenda o que a pessoa precisa, colete os detalhes que a equipe vai querer (o que é, modelo, quando precisa, fotos se ela mandar) e chame registrar_pedido com tipo orcamento. Nunca dê valor: diga que a equipe analisa e responde por aqui.`);
  }
  const c = v.cfg;
  const regras: string[] = [];
  const sit = situacaoLoja(c);
  if (c.pedidos) {
    if (sit.pausada) regras.push(`AGORA: os pedidos estão pausados pela equipe (cozinha lotada ou intervalo). Não registre pedidos agora: peça desculpas, diga que logo voltam e ofereça avisar. Você ainda pode tirar dúvidas.`);
    else if (c.horario_ativo) {
      regras.push(
        `HORÁRIO DE PEDIDOS: só se recebe pedidos nos horários do negócio. ${sit.aberta ? "Agora está aberto." : `Agora está FECHADO${sit.proxima ? ` (abre ${sit.proxima})` : ""}.`} ${c.fora_horario === "aceitar" ? "Fora do horário você pode anotar o pedido para a abertura: deixe claro ao cliente que será preparado só quando abrir." : "Fora do horário NÃO registre pedido: informe quando abre e se coloque à disposição."}`,
      );
    }
    if (c.pedido_minimo > 0) regras.push(`Pedido mínimo: ${brl(c.pedido_minimo)}${c.entrega && c.pedido_minimo_entrega > 0 ? ` (para entrega: ${brl(c.pedido_minimo_entrega)})` : ""}. Abaixo disso, sugira completar o pedido.`);
    else if (c.entrega && c.pedido_minimo_entrega > 0) regras.push(`Pedido mínimo para entrega: ${brl(c.pedido_minimo_entrega)}.`);
    if (c.entrega) {
      if (c.taxa_modo === "bairro" && c.areas.length > 0) {
        regras.push(`Taxa por bairro: ${c.areas.map((a) => `${a.nome} ${brl(a.taxa)}${a.prazo_min ? ` (${textoPrazo(a.prazo_min)})` : ""}`).join("; ")}. Pergunte o bairro e informe a taxa antes do resumo. Bairro fora da lista: diga que não entrega lá e ofereça retirada.`);
      } else if (c.entrega_taxa > 0) regras.push(`Taxa de entrega: ${brl(c.entrega_taxa)}.`);
      if (c.frete_gratis_acima > 0) regras.push(`Frete grátis em pedidos a partir de ${brl(c.frete_gratis_acima)}.`);
      if (c.raio_km > 0) regras.push(`Entregamos até ${c.raio_km} km do endereço da loja.`);
    }
    if (c.pagar_antes === "sempre") regras.push("Pagamento ANTECIPADO obrigatório (Pix ou link): não aceite pagar na entrega.");
    else if (c.pagar_antes === "entrega") regras.push("Para ENTREGA o pagamento é antecipado (Pix ou link); pagar na hora só vale para retirada.");
    if (c.pagar_entrega && c.entrega_formas.length > 0) {
      const rot: Record<string, string> = { dinheiro: "dinheiro", cartao: "cartão (maquininha)", pix: "Pix" };
      regras.push(`Na entrega/retirada aceitamos: ${c.entrega_formas.map((f) => rot[f]).join(", ")}.${c.pergunta_troco && c.entrega_formas.includes("dinheiro") ? " Se for dinheiro, pergunte se precisa de troco e para quanto (troco_para)." : ""}`);
    }
    if (c.desconto_pix_pct > 0) regras.push(`Quem paga por Pix (link ou Pix da loja) ganha ${c.desconto_pix_pct}% de desconto nos itens; avise antes do resumo.`);
    if (c.cupons.length > 0) regras.push("Se o cliente informar um cupom, envie o código em cupom; nunca ofereça cupom por conta própria nem invente códigos.");
    if (c.capacidade_max > 0) regras.push(`Se a ferramenta indicar sobrecarga, avise que o prazo hoje está maior (+${textoPrazo(c.capacidade_extra_min)}).`);
    if (c.encomenda_ativo) regras.push(`Encomenda: o cliente pode pedir para outro dia ou horário, com pelo menos ${textoPrazo(c.encomenda_horas * 60)} de antecedência (use para_quando). Itens "sob encomenda" só saem assim.`);
    regras.push("Cada produto pode ter OPÇÕES (tamanho, sabor, adicionais) e regras próprias: consultar_catalogo mostra. Pergunte as opções obrigatórias antes do resumo e use os nomes exatos. Se um item estiver pausado, só em retirada ou tiver quantidade máxima, explique com gentileza.");
    regras.push(c.cliente_cancela ? "Se o cliente pedir para cancelar um pedido que a equipe ainda não começou a preparar, chame solicitar_atendimento_humano avisando do cancelamento." : "Pedido registrado não é cancelado pelo robô: se o cliente quiser cancelar, chame solicitar_atendimento_humano.");
  }
  if (regras.length) l.push(regras.join("\n"));
  l.push(
    `Depois de registrar_pedido, siga SEMPRE o campo aviso_para_voce da resposta e, se houver informe_tambem, passe essa informação ao cliente. Nunca diga que o pedido está confirmado, em preparo ou pago antes de a ferramenta autorizar. Se o resultado for item_esgotado, ofereça outra opção ou a quantidade disponível; se for item_nao_encontrado, confira o catálogo ou chame solicitar_atendimento_humano. Se for abaixo_do_minimo, item_pausado, quantidade_maxima, item_so_retirada, opcao_obrigatoria, opcao_invalida, cupom_invalido ou encomenda_antecedencia, explique com gentileza e ajude o cliente a resolver.`,
  );
  return l.join("\n\n");
}

/** Como o atendimento começa e as regras de serviço/misto. Vale para todo negócio que salvou a aba Vendas e pedidos. */
function linhasAtendimento(v: VendasContexto, comoConheceu: string | null | undefined) {
  const c = v.cfg;
  const l: string[] = [];
  const quem = c.servicos && (c.pedidos || c.orcamento) ? "serviços (agenda) e produtos/pedidos" : c.servicos ? "serviços (agenda)" : "produtos/pedidos";
  l.push(`O QUE ESTE NEGÓCIO OFERECE PELO WHATSAPP: ${quem}.${!c.servicos ? " NÃO ofereça nem fale de agendamento de horário: aqui o cliente compra pelo pedido." : ""}${c.servicos && (c.pedidos || c.orcamento) ? " Decida pelo tipo do item: serviço vai para a agenda, produto vai para o pedido. Se o cliente não deixar claro, pergunte se quer agendar ou fazer um pedido." : ""}${c.servicos && c.pedidos && c.sugerir_produto ? " Ao fechar um serviço, você pode sugerir UM produto relacionado, uma vez, sem insistir." : ""}`);
  const origens = ORIGENS.filter(([k]) => c.origens[k]);
  if (origens.length) {
    const ref = (comoConheceu ?? "").toLowerCase();
    const achada = origens.find(([k, nome]) => ref.includes(k) || ref.includes(nome.toLowerCase()) || (k === "anuncio" && /an[uú]ncio|propaganda|tr[aá]fego/.test(ref)) || (k === "indicacao" && /indica/.test(ref)));
    const fmt = ([k, nome]: [string, string]) => `${nome}: saudação "${c.origens[k as keyof typeof c.origens]?.saudacao || "(a sua padrão)"}"${c.origens[k as keyof typeof c.origens]?.oferta ? `; oferta: ${c.origens[k as keyof typeof c.origens]?.oferta}` : ""}`;
    l.push(
      achada
        ? `ORIGEM DO CLIENTE: esta pessoa veio do ${achada[1]}. Na primeira resposta use este tom/saudação: ${fmt(achada)}. Só cite a oferta se fizer sentido na conversa.`
        : `ORIGEM DO CLIENTE: se a conversa mostrar de onde a pessoa veio, adapte a primeira resposta: ${origens.map(fmt).join(" | ")}.`,
    );
  }
  if (c.perguntas.length) l.push(`PERGUNTAS INICIAIS: antes de avançar na venda, descubra de forma leve (uma ou duas por vez, nunca como formulário): ${c.perguntas.join("; ")}. Use as respostas para recomendar melhor e registre o que for importante com anotar_no_contato.`);
  if (c.recompra) l.push("Se o cliente já comprou antes, ofereça repetir o último pedido (veja o histórico) e confirme os itens antes de registrar.");
  if (c.servicos) {
    const s = c.servico;
    const r: string[] = [];
    if (s.aprovar_horario === "equipe") r.push("Horários marcados por você precisam da aprovação da equipe: depois de combinar com o cliente, chame solicitar_atendimento_humano com o pedido de horário e diga que a equipe confirma em breve. Não prometa o horário como garantido.");
    if (s.aprovar_horario === "preagenda") r.push("Você NÃO marca horários: colete o serviço, dia e horário preferidos e chame solicitar_atendimento_humano para a equipe marcar.");
    if (s.cancel_horas > 0) r.push(`Política de cancelamento e remarcação: só até ${textoPrazo(s.cancel_horas * 60)} antes do horário${s.cancel_perde_sinal ? "; depois disso o sinal é perdido" : ""}. Se passou do prazo, explique com gentileza e chame solicitar_atendimento_humano.`);
    if (s.max_remarcacoes > 0) r.push(`Cada cliente pode remarcar no máximo ${s.max_remarcacoes} vez(es) o mesmo atendimento.`);
    if (!s.robo_remarca) r.push("Você não remarca nem cancela sozinho: peça à equipe com solicitar_atendimento_humano.");
    if (s.intervalo_min > 0) r.push(`A agenda já reserva ${s.intervalo_min} min de intervalo entre atendimentos.`);
    if (s.convenios.trim()) r.push(`Convênios aceitos: ${s.convenios.trim()}. Se perguntarem por outro, diga que a equipe confirma.`);
    r.push("Se um serviço trouxer regras.sinal em consultar_catalogo (valor ou %), peça esse sinal por Pix/link (solicitar_pagamento_pix) ANTES de confirmar o horário, e só diga que está garantido depois que o cliente topar pagar. Se trouxer regras.orientacoes, repasse ao confirmar.");
    if (s.orientacoes.trim()) r.push(`Depois de confirmar um agendamento, inclua esta orientação: ${s.orientacoes.trim()}`);
    if (r.length) l.push(`REGRAS DOS SERVIÇOS (definidas pelo dono):\n${r.map((x) => `- ${x}`).join("\n")}`);
  }
  return l.join("\n\n");
}

/** Negócios liberados pelo Vespa para remarcar e cancelar pelo robô mesmo sem o plano incluir. */
const REMARCACAO_LIBERADA = new Set([
  "8778d4f9-f9da-4c04-a18b-28791fe3fdcd", // Alex barbearia visagista (17/12/2026)
]);
const podeRemarcar = (plano: string | null | undefined, tenantId: string) => temRecurso(plano, "cancelamento_pelo_chat") || REMARCACAO_LIBERADA.has(tenantId);

/** Ferramentas que o plano do negócio inclui (as demais nem aparecem para a IA). */
function ferramentasDoPlano(plano: string | null | undefined, temMidia = false, temFunil = false, vendas?: VendasContexto | null, tenantId = "") {
  return [...TOOLS, ...(temMidia ? [FERRAMENTA_MIDIA] : []), ...(temFunil ? [FERRAMENTA_FUNIL] : []), ...(registraPedidos(vendas) ? [ferramentaPedido(vendas, plano)] : [])].filter(
    (f) =>
      !(f.name === "entrar_lista_espera" && !temRecurso(plano, "fila_espera")) &&
      !(f.name === "remarcar_ou_cancelar_agendamento" && !podeRemarcar(plano, tenantId)) &&
      !(f.name === "solicitar_pagamento_pix" && !temRecurso(plano, "sinal_antecipado")) &&
      !(vendas && !vendas.cfg.servicos && ["consultar_disponibilidade", "criar_agendamento", "remarcar_ou_cancelar_agendamento", "entrar_lista_espera"].includes(f.name)) &&
      !(vendas && vendas.cfg.servicos && vendas.cfg.servico.aprovar_horario !== "robo" && f.name === "criar_agendamento") &&
      !(vendas && vendas.cfg.servicos && !vendas.cfg.servico.robo_remarca && f.name === "remarcar_ou_cancelar_agendamento"),
  );
}

async function chamarClaude(system: SistemaIA, messages: ClaudeMessage[], plano: string | null | undefined, temMidia: boolean, temFunil: boolean, vendas?: VendasContexto | null, tenantId?: string) {
  const res = await fetch(ANTHROPIC_API, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      system,
      messages,
      tools: ferramentasDoPlano(plano, temMidia, temFunil, vendas, tenantId),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message ?? "Falha ao chamar a IA");
  }
  return data as { content: ClaudeContentBlock[]; stop_reason: string; usage?: import("@/lib/consumo-ia").UsoIA };
}

type Slot = { professional_id: string; professional_nome: string; data_hora: string };

/** Mensagem de confirmação montada a partir do resultado de criar_agendamento (usada se o modelo não responder a tempo). */
function textoConfirmacaoReserva(resultado: string): string {
  try {
    const r = JSON.parse(resultado) as { professional_nome?: string; data_hora?: string; servico?: string };
    const quando = r.data_hora
      ? new Date(r.data_hora).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      : "";
    return `Prontinho, está agendado${r.servico ? ` (${r.servico})` : ""}${quando ? ` para ${quando}` : ""}${r.professional_nome ? ` com ${r.professional_nome}` : ""}. Qualquer coisa, é só me chamar por aqui! 😊`;
  } catch {
    return "Prontinho, seu horário está agendado. Qualquer coisa, é só me chamar por aqui! 😊";
  }
}

/** Move o cliente no funil do CRM (o banco só deixa andar para frente). Nunca derruba a conversa. */
async function avancarFunil(ctx: ContextoConversa, alvo: "contato" | "agendado", secret: string, supabaseUrl: string, anonKey: string) {
  if (ctx.simulacao) return;
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const { error } = await createClient(supabaseUrl, anonKey).rpc("ia_avancar_funil", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
      p_contact_id: ctx.contactId,
      p_alvo: alvo,
    });
    if (error) console.error("[ia] falha ao avançar funil:", error.message);
  } catch (err) {
    console.error("[ia] falha ao avançar funil", err);
  }
}

// Única lista de ferramentas que podem rodar de verdade no modo teste (só
// leem dados). Tudo que não está aqui é bloqueado — se alguém criar uma
// ferramenta nova que grava, ela já nasce bloqueada na simulação.
const FERRAMENTAS_SOMENTE_LEITURA = new Set([
  "consultar_disponibilidade",
  "consultar_catalogo",
  "consultar_avisos_ativos",
  "enviar_midia", // só escolhe os arquivos; quem envia é o webhook (o simulador apenas mostra)
]);

/** O que o robô diz ao cliente depois de chamar a equipe (vale para todos os negócios). */
const AVISO_EQUIPE_CHAMADA =
  'Alerta criado para a equipe. Na resposta ao cliente: primeiro responda o que ele perguntou e que você já sabe; sobre o que ficou pendente, diga com estas palavras (ajuste só o necessário para soar natural): "Esse detalhe da sua pergunta vou precisar confirmar com a equipe, já criei um alerta para o time. Posso te ajudar em mais alguma coisa?". Se for reclamação ou pedido para falar com uma pessoa, peça desculpas ou confirme o pedido, avise que já criou o alerta para o time e pergunte se pode ajudar em mais alguma coisa.';

async function executarFerramenta(
  nome: string,
  input: Record<string, unknown>,
  ctx: ContextoConversa,
  secret: string,
  supabaseUrl: string,
  anonKey: string,
  midias: MidiaDoNegocio[],
  regras: Regras,
  fila: MidiaParaEnviar[],
): Promise<{ resultado: string; handoff: boolean; slots?: Slot[]; reservaFeita?: boolean }> {
  if (!ferramentasDoPlano(ctx.plano, midias.length > 0, Boolean(ctx.funilAtivo), ctx.vendas, ctx.tenantId).some((f) => f.name === nome)) {
    return { resultado: "Esse recurso não está disponível neste atendimento. Siga a conversa sem usá-lo; se precisar, chame solicitar_atendimento_humano.", handoff: false };
  }
  if (ctx.simulacao && nome === "solicitar_atendimento_humano") {
    return { resultado: AVISO_EQUIPE_CHAMADA, handoff: true };
  }
  if (ctx.simulacao && !FERRAMENTAS_SOMENTE_LEITURA.has(nome)) {
    return {
      resultado: "Modo teste: ação simulada com sucesso. Nada foi gravado, enviado nem cobrado de verdade. Siga a conversa normalmente, como se tivesse dado certo.",
      handoff: false,
    };
  }

  const { createClient } = await import("@supabase/supabase-js");
  const supabase = createClient(supabaseUrl, anonKey);

  if (nome === "registrar_pedido") {
    const v = ctx.vendas;
    if (!v) return { resultado: JSON.stringify({ erro: "vendas_desligadas" }), handoff: false };
    const tipo = input.tipo === "orcamento" ? "orcamento" : "pedido";
    if ((tipo === "pedido" && !v.cfg.pedidos) || (tipo === "orcamento" && !v.cfg.orcamento)) {
      return { resultado: JSON.stringify({ erro: "tipo_nao_atendido", aviso_para_voce: "Este negócio não atende isso pelo WhatsApp. Chame solicitar_atendimento_humano." }), handoff: false };
    }
    const formas = formasDePagamento(v, ctx.plano);
    let forma = String(input.forma_pagamento ?? "");
    if (tipo === "orcamento") forma = "a_combinar";
    else if (formas.length === 0) forma = "a_combinar";
    else if (!formas.includes(forma)) {
      return { resultado: JSON.stringify({ erro: "forma_pagamento_invalida", formas_disponiveis: formas, aviso_para_voce: "Peça ao cliente para escolher uma das formas disponíveis." }), handoff: false };
    }
    let entrega: string | null = null;
    if (tipo === "pedido") {
      entrega = input.entrega === "entrega" ? "entrega" : input.entrega === "retirada" ? "retirada" : v.cfg.retirada && !v.cfg.entrega ? "retirada" : null;
      if (!entrega || (entrega === "entrega" && !v.cfg.entrega) || (entrega === "retirada" && !v.cfg.retirada)) {
        return { resultado: JSON.stringify({ erro: "entrega_invalida", aviso_para_voce: "Pergunte ao cliente como ele quer receber, dentro do que o negócio oferece." }), handoff: false };
      }
      if (entrega === "entrega" && !String(input.endereco ?? "").trim()) {
        return { resultado: JSON.stringify({ erro: "falta_endereco", aviso_para_voce: "Peça o endereço completo para a entrega antes de registrar." }), handoff: false };
      }
    }
    const itens = Array.isArray(input.itens) ? (input.itens as Record<string, unknown>[]).slice(0, 40) : [];
    let obsFinal = typeof input.observacao === "string" ? input.observacao : "";
    let taxa = v.cfg.entrega_taxa;
    let prazoArea: number | null = null;
    let paraQuando: string | null = null;
    if (tipo === "pedido") {
      const sit = situacaoLoja(v.cfg);
      if (sit.pausada) return { resultado: JSON.stringify({ erro: "pedidos_pausados", aviso_para_voce: "Os pedidos estão pausados agora pela equipe. Peça desculpas, diga que logo voltam e ofereça avisar. Não registre." }), handoff: false };
      const ehEncomenda = typeof input.para_quando === "string" && !Number.isNaN(Date.parse(input.para_quando));
      if (ehEncomenda) {
        if (!v.cfg.encomenda_ativo) return { resultado: JSON.stringify({ erro: "sem_encomenda", aviso_para_voce: "Este negócio não aceita pedidos para outro horário. Registre só para agora, ou ofereça falar com a equipe." }), handoff: false };
        paraQuando = new Date(String(input.para_quando)).toISOString();
        obsFinal = [`ENCOMENDA para ${new Date(paraQuando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`, obsFinal].filter(Boolean).join(" | ");
      } else if (!sit.aberta) {
        if (v.cfg.fora_horario === "informar") {
          return { resultado: JSON.stringify({ erro: "fora_do_horario", proxima_abertura: sit.proxima, aviso_para_voce: `Estamos fechados para pedidos agora${sit.proxima ? ` (abrimos ${sit.proxima})` : ""}. Informe com gentileza e não registre.` }), handoff: false };
        }
        obsFinal = [`PEDIDO FORA DO HORÁRIO: preparar só quando abrir${sit.proxima ? ` (${sit.proxima})` : ""}`, obsFinal].filter(Boolean).join(" | ");
      }
      if (forma === "na_entrega" && !podePagarNaEntrega(v, entrega)) {
        return { resultado: JSON.stringify({ erro: "pagamento_antecipado", aviso_para_voce: "Neste caso o pagamento precisa ser antecipado (Pix ou link). Ofereça essas formas." }), handoff: false };
      }
      if (forma === "na_entrega" && typeof input.troco_para === "number" && input.troco_para > 0) obsFinal = [`Troco para ${brl(input.troco_para)}`, obsFinal].filter(Boolean).join(" | ");
      if (entrega === "entrega") {
        const t = taxaParaBairro(v.cfg, typeof input.bairro === "string" ? input.bairro : null);
        if (!t.ok) return { resultado: JSON.stringify({ erro: "bairro_nao_atendido", aviso_para_voce: "Pergunte o bairro (ou confira) — ele não está na lista de entrega. Se não for atendido, ofereça retirada." }), handoff: false };
        taxa = t.taxa;
        prazoArea = t.prazo_min;
      }
    }
    const { data: ped, error: errPed } = await supabase.rpc("ia_pedido_criar", {
      p_secret: secret,
      p_tenant: ctx.tenantId,
      p_contact: ctx.contactId,
      p_conversation: ctx.conversationId,
      p_tipo: tipo,
      p_itens: itens.map((i) => ({ nome: String(i.nome ?? ""), quantidade: Number(i.quantidade) || 1, observacao: typeof i.observacao === "string" ? i.observacao : null, opcoes: Array.isArray(i.opcoes) ? i.opcoes : [] })),
      p_descricao: typeof input.descricao === "string" ? input.descricao : null,
      p_observacao: obsFinal || null,
      p_entrega: entrega,
      p_endereco: typeof input.endereco === "string" ? input.endereco : null,
      p_pagamento: forma,
      p_taxa: taxa,
      p_para: paraQuando,
      p_cupom: typeof input.cupom === "string" && input.cupom.trim() ? input.cupom.trim() : null,
      p_origem: ctx.contactComoConheceu?.slice(0, 40) ?? null,
    });
    const p = ped as { ok?: boolean; erro?: string; id?: string; numero?: number; valor?: number; desconto?: number; sobrecarga?: boolean; status?: string; itens?: { product_id: string | null; nome: string; qtd: number; preco_unit: number }[] } | null;
    if (errPed || !p?.ok || !p.id) {
      if (errPed) console.error("[ia] registrar_pedido falhou", errPed.message);
      const orientacao: Record<string, string> = {
        item_esgotado: "Algum item não tem estoque suficiente. Diga isso com gentileza e ofereça outra opção ou a quantidade disponível.",
        item_nao_encontrado: "Não achei esse item no catálogo. Confira o nome com consultar_catalogo ou chame solicitar_atendimento_humano.",
        item_sem_preco: "Esse item ainda não tem preço cadastrado. Chame solicitar_atendimento_humano.",
        pedido_sem_itens: "O pedido está sem itens. Pergunte o que o cliente quer.",
        item_pausado: "Esse item está indisponível hoje. Peça desculpas e ofereça outra opção.",
        quantidade_maxima: "A quantidade pedida passa do máximo por pedido desse item. Informe o máximo e ajuste com o cliente.",
        item_so_retirada: "Esse item é só para retirada. Ofereça retirar ou tirar o item do pedido.",
        opcao_obrigatoria: "Falta o cliente escolher uma opção obrigatória do produto (veja grupo e escolhas no resultado). Pergunte e registre de novo.",
        opcao_invalida: "Essa opção não existe nesse produto. Confira as opções com consultar_catalogo e pergunte de novo.",
        abaixo_do_minimo: "O pedido está abaixo do mínimo (veja minimo e total no resultado). Sugira completar o pedido.",
        cupom_invalido: "Esse cupom não é válido. Diga isso com gentileza e siga sem cupom, se o cliente quiser.",
        precisa_data_encomenda: "Esse item é sob encomenda: pergunte para quando o cliente quer (respeitando a antecedência) e envie em para_quando.",
        encomenda_antecedencia: "A data pedida não respeita a antecedência mínima da encomenda. Informe o prazo e combine outra data.",
      };
      return { resultado: JSON.stringify({ ...(p ?? { erro: "falha" }), aviso_para_voce: orientacao[p?.erro ?? ""] ?? "Não consegui registrar. Chame solicitar_atendimento_humano." }), handoff: false };
    }

    const resumo = (p.itens ?? []).map((i) => `${i.qtd}x ${i.nome}`).join(", ");
    const sobre = p.sobrecarga ? ` Atenção: hoje estamos com muitos pedidos; avise que o prazo está maior (+${textoPrazo(v.cfg.capacidade_extra_min)}).` : "";
    const areaTxt = prazoArea ? ` O prazo de entrega para o bairro é de cerca de ${textoPrazo(prazoArea)}.` : "";
    const base = { ok: true, numero: p.numero, total: brl(Number(p.valor ?? 0)), itens: resumo, ...(p.desconto ? { desconto_aplicado: brl(Number(p.desconto)) } : {}), ...((sobre || areaTxt) ? { informe_tambem: `${sobre}${areaTxt}`.trim() } : {}) };

    // Equipe avisada no celular assim que o pedido precisa dela (os que esperam pagamento avisam só quando pagarem).
    if (p.status === "novo" || p.status === "em_preparo") {
      await avisarEquipe(ctx.tenantId, {
        titulo: tipo === "orcamento" ? `Novo pedido de orçamento #${p.numero}` : p.status === "novo" ? `Novo pedido #${p.numero}` : `Pedido #${p.numero} entrou em preparo`,
        corpo: `${ctx.contactNome || "Cliente"}: ${tipo === "orcamento" ? String(input.descricao ?? "").slice(0, 80) : `${resumo} · ${brl(Number(p.valor ?? 0))}`}`,
        tag: `pedido-${p.id}`,
      });
    }

    if (tipo === "orcamento") {
      return { resultado: JSON.stringify({ ...base, aviso_para_voce: "Orçamento registrado. Diga que a equipe vai analisar e responder por aqui com o valor. Não cite valor." }), handoff: false };
    }

    // Pagamento online (Asaas): o link sai agora, ou só depois que a equipe aprovar (decisão do dono).
    if (forma === "online" && p.status === "aguardando_pagamento") {
      try {
        const conta = await lerContaAsaas(ctx.tenantId);
        if (!conta) throw new Error("sem conta Asaas");
        const r = await criarLinkPagamento(conta, Number(p.valor), `Pedido ${p.numero}`, `Pedido #${p.numero} · ${resumo}`.slice(0, 120));
        const { data: cobId, error: errCob } = await supabase.rpc("cobranca_criar", {
          p_secret: secret,
          p_tenant: ctx.tenantId,
          p_contact: ctx.contactId,
          p_professional: null,
          p_appointment: null,
          p_conversation: ctx.conversationId,
          p_itens: (p.itens ?? []).map((i) => ({ product_id: i.product_id, nome: i.nome, qtd: i.qtd, preco_unit: i.preco_unit })),
          p_desconto: Number(p.desconto ?? 0),
          p_valor: Number(p.valor),
          p_forma: "link",
          p_origem: "robo",
          p_asaas_id: r.id,
          p_url: r.url,
          p_pix: null,
        });
        if (errCob || !cobId) throw new Error(errCob?.message ?? "cobranca_criar");
        await supabase.rpc("ia_pedido_cobranca", { p_secret: secret, p_pedido: p.id, p_cobranca: cobId });
        const exige = v.quem === "ok";
        return {
          resultado: JSON.stringify({
            ...base,
            link_de_pagamento: r.url,
            aviso_para_voce: `Pedido #${p.numero} registrado. Mande o link e diga que lá ele escolhe Pix ou cartão e que a confirmação do pagamento é automática. ${exige ? "Depois de pago, a equipe confirma o pedido e avisamos por aqui." : "Depois de pago, o pedido já entra em preparo."} Não diga que o pedido já está sendo preparado.`,
          }),
          handoff: false,
        };
      } catch (err) {
        console.error("[ia] link do pedido falhou", err);
        return {
          resultado: JSON.stringify({ ...base, aviso_para_voce: `Pedido #${p.numero} registrado, mas não consegui gerar o link de pagamento agora. Diga que a equipe envia o pagamento em instantes. Chame solicitar_atendimento_humano.` }),
          handoff: false,
        };
      }
    }

    if (forma === "online") {
      return {
        resultado: JSON.stringify({ ...base, aviso_para_voce: `Pedido #${p.numero} enviado para a equipe aprovar. Diga que assim que a loja confirmar, o link de pagamento chega por aqui. Não mande link nem diga que está em preparo.` }),
        handoff: false,
      };
    }

    if (forma === "pix_loja" && v.pix) {
      const copia = gerarPixCopiaECola({ chave: v.pix.chave, beneficiario: v.pix.beneficiario, cidade: v.pix.cidade, valor: Number(p.valor), txid: `P${p.numero}` });
      return {
        resultado: JSON.stringify({
          ...base,
          pix_copia_e_cola: copia,
          aviso_para_voce: `Pedido #${p.numero} registrado. Mande o código do Pix sozinho numa mensagem, exatamente como veio, e diga para colar no Pix Copia e Cola do banco. Avise que a equipe confere o pagamento e confirma o pedido por aqui. Se ele mandar o comprovante, agradeça e diga que a equipe confere. Não diga que o pagamento foi recebido.`,
        }),
        handoff: false,
      };
    }

    return {
      resultado: JSON.stringify({
        ...base,
        aviso_para_voce:
          p.status === "em_preparo"
            ? `Pedido #${p.numero} registrado e já entrou em preparo. Confirme ao cliente${forma === "na_entrega" ? ", lembrando que o pagamento é na entrega ou retirada" : ""}.`
            : `Pedido #${p.numero} enviado para a equipe aprovar${forma === "na_entrega" ? " (pagamento na entrega ou retirada)" : ""}. Diga que você avisa por aqui assim que a loja confirmar. Não diga que está em preparo.`,
      }),
      handoff: false,
    };
  }

  if (nome === "mover_funil") {
    await supabase.rpc("ia_funil_evento", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
      p_contact_id: ctx.contactId,
      p_evento: String(input.evento ?? ""),
      p_motivo: typeof input.motivo === "string" ? input.motivo : null,
    });
    return { resultado: "Registrado. Continue a conversa normalmente, sem falar disso.", handoff: false };
  }

  if (nome === "atualizar_contato") {
    // Não troca um nome completo já salvo só pelo primeiro nome (ex.: "Diego Vespasiano" -> "Diego").
    const novoNome = typeof input.nome === "string" ? input.nome.trim() : "";
    const atual = (ctx.contactNome ?? "").trim();
    const encurtaria = !!novoNome && !!atual && atual.toLowerCase().startsWith(novoNome.toLowerCase()) && atual.length > novoNome.length;
    await supabase.rpc("ia_atualizar_contato", {
      p_secret: secret,
      p_contact_id: ctx.contactId,
      p_tenant_id: ctx.tenantId,
      p_nome: novoNome && !encurtaria ? novoNome : null,
      p_email: input.email ?? null,
      p_tipo_relacionamento: input.tipo_relacionamento ?? null,
      p_como_conheceu: input.como_conheceu ?? null,
      p_indicado_por: input.indicado_por ?? null,
    });
    if (typeof input.instagram === "string" && input.instagram.trim()) {
      await supabase.rpc("ia_definir_instagram", { p_secret: secret, p_contact_id: ctx.contactId, p_tenant_id: ctx.tenantId, p_instagram: input.instagram });
    }
    if (ctx.usaEmpresa && typeof input.empresa === "string" && input.empresa.trim()) {
      await supabase.rpc("ia_definir_empresa", {
        p_secret: secret,
        p_contact_id: ctx.contactId,
        p_tenant_id: ctx.tenantId,
        p_empresa: input.empresa.trim(),
      });
    }
    return { resultado: "ok", handoff: false };
  }

  if (nome === "anotar_no_contato") {
    const texto = typeof input.texto === "string" ? input.texto.trim() : "";
    if (texto) {
      await supabase.rpc("ia_anotar_contato", {
        p_secret: secret,
        p_contact_id: ctx.contactId,
        p_tenant_id: ctx.tenantId,
        p_texto: texto,
      });
    }
    return { resultado: "ok", handoff: false };
  }

  if (nome === "parar_mensagens_automaticas" || nome === "voltar_a_receber_mensagens_automaticas") {
    await supabase.rpc("whatsapp_definir_opt_out", {
      p_secret: secret,
      p_contact_id: ctx.contactId,
      p_aceita: nome === "voltar_a_receber_mensagens_automaticas",
    });
    return { resultado: "ok", handoff: false };
  }

  if (nome === "solicitar_atendimento_humano") {
    // Já está esperando a equipe: não abre outro chamado (só uma reclamação nova ainda é registrada).
    if (ctx.aguardandoEquipe && input.reclamacao !== true) {
      return { resultado: "A equipe já foi avisada e ainda vai responder. Siga respondendo o que o cliente perguntou.", handoff: false };
    }
    if (input.reclamacao === true) await supabase.rpc("ia_marcar_reclamacao", { p_secret: secret, p_conversation_id: ctx.conversationId });
    await supabase.rpc("ia_solicitar_handoff", {
      p_secret: secret,
      p_conversation_id: ctx.conversationId,
      p_tenant_id: ctx.tenantId,
      p_motivo: input.motivo ?? "não especificado",
    });
    // Aviso no celular de quem o dono escolheu na implantação ("Precisam de você"). Não espera: a resposta ao cliente segue.
    void avisarEquipe(ctx.tenantId, {
      titulo: "Precisam de você",
      corpo: `${ctx.contactNome || "Cliente"}: ${String(input.motivo ?? "pediu para falar com uma pessoa").slice(0, 90)}`,
      url: "/conversas",
      tag: `humano-${ctx.conversationId}`,
    });
    return { resultado: AVISO_EQUIPE_CHAMADA, handoff: true };
  }

  if (nome === "consultar_disponibilidade") {
    const { data, error } = await supabase.rpc("ia_consultar_disponibilidade", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
      p_duracao_minutos: input.duracao_minutos ?? 30,
      p_professional_id: input.profissional_id ?? null,
      p_a_partir_de: lerDataHora(input.a_partir_de),
    });
    if (error) return { resultado: JSON.stringify({ erro: error.message }), handoff: false };
    const slots = (data as { slots?: Slot[] } | null)?.slots ?? [];
    // Essas opções também vão sair como lista clicável no WhatsApp (ver
    // route.ts) — avisa o modelo pra não precisar enumerar cada uma em
    // texto corrido, só confirmar que vai mandar as opções.
    const emBrasilia = retornoEmBrasilia(data);
    const resultadoComDica =
      slots.length > 0
        ? { ...(emBrasilia as object), aviso_para_voce: "Essas opções também aparecerão como lista clicável pro cliente. Sua resposta em texto pode ser curta, tipo 'Encontrei esses horários, escolhe um aí 👇' — sem precisar listar cada um por escrito." }
        : emBrasilia;
    return { resultado: JSON.stringify(resultadoComDica), handoff: false, slots };
  }

  if (nome === "criar_agendamento") {
    const dataHora = lerDataHora(input.data_hora);
    if (!dataHora) return { resultado: JSON.stringify({ erro: "data_hora_invalida" }), handoff: false };
    const { data, error } = await supabase.rpc("ia_criar_agendamento", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
      p_contact_id: ctx.contactId,
      p_professional_id: input.profissional_id,
      p_servico: input.servico,
      p_data_hora: dataHora,
      p_duracao_minutos: input.duracao_minutos ?? 30,
    });
    if (error) return { resultado: JSON.stringify({ erro: error.message }), handoff: false };
    const reservaFeita = Boolean((data as { ok?: boolean })?.ok);
    if (reservaFeita) await avancarFunil(ctx, "agendado", secret, supabaseUrl, anonKey);
    // Cliente que quiser levar o horário para a própria agenda: o robô oferece este link (só envia se ele aceitar).
    const comLink = reservaFeita && ctx.identidadeAssistente?.link_calendario
      ? {
          ...(retornoEmBrasilia(data) as object),
          link_google_agenda_cliente: linkAdicionarAgenda({
            titulo: `${String(input.servico ?? "Atendimento")} · ${ctx.tenantNome}`,
            inicioIso: new Date(dataHora).toISOString(),
            duracaoMin: Number(input.duracao_minutos ?? 30),
            detalhes: "Agendado pela ivva",
          }),
          aviso_para_voce: "Depois de confirmar o horário, pergunte em uma frase se o cliente quer colocar na agenda dele. Só se disser que sim, envie link_google_agenda_cliente. Não envie o link sem ele pedir.",
        }
      : retornoEmBrasilia(data);
    return { resultado: JSON.stringify(comLink), handoff: false, reservaFeita };
  }

  if (nome === "remarcar_ou_cancelar_agendamento") {
    const { data, error } = await supabase.rpc("ia_remarcar_ou_cancelar_agendamento", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
      p_contact_id: ctx.contactId,
      p_acao: input.acao,
      p_appointment_id: input.appointment_id ?? null,
      p_nova_data_hora: lerDataHora(input.nova_data_hora),
    });
    if (error) return { resultado: JSON.stringify({ erro: error.message }), handoff: false };

    const resultado = data as {
      ok?: boolean;
      status?: string;
      professional_id?: string;
    } | null;

    // Vaga acabou de abrir — avisa quem estiver na lista de espera desse
    // profissional, sem esperar o cron (que só roda 1x/dia). Falha aqui
    // nunca deve quebrar a resposta pro cliente que cancelou.
    if (
      resultado?.ok &&
      resultado.status === "cancelado" &&
      resultado.professional_id &&
      (await podeEnviarAutomatico(supabase, secret, { tenantId: ctx.tenantId }))
    ) {
      try {
        const { data: aviso } = await supabase.rpc("ia_notificar_proximo_lista_espera", {
          p_secret: secret,
          p_tenant_id: ctx.tenantId,
          p_professional_id: resultado.professional_id,
        });
        const item = aviso as {
          ok?: boolean;
          contact_nome?: string;
          contact_telefone?: string;
          preferencia_horario?: string;
          professional_nome?: string;
          phone_number_id?: string;
          access_token?: string;
        } | null;
        if (item?.ok && item.contact_telefone && item.phone_number_id && item.access_token) {
          const primeiroNome = item.contact_nome?.trim().split(/\s+/)[0] ?? "";
          const texto = `Oi${primeiroNome ? " " + primeiroNome : ""}! Abriu uma vaga com ${item.professional_nome ?? "a gente"}${
            item.preferencia_horario ? ` (${item.preferencia_horario})` : ""
          } — quer confirmar? Responde aqui que eu já deixo marcado.`;
          await sendWhatsAppText(
            { phoneNumberId: item.phone_number_id, token: item.access_token },
            item.contact_telefone,
            texto,
          );
        }
      } catch (err) {
        console.error("[ai] falha ao avisar lista de espera", err);
      }
    }

    return { resultado: JSON.stringify(retornoEmBrasilia(data)), handoff: false, reservaFeita: Boolean(resultado?.ok) };
  }

  if (nome === "entrar_lista_espera") {
    const { data, error } = await supabase.rpc("ia_entrar_lista_espera", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
      p_contact_id: ctx.contactId,
      p_professional_id: input.profissional_id ?? null,
      p_preferencia_horario: input.preferencia_horario ?? null,
    });
    if (error) return { resultado: JSON.stringify({ erro: error.message }), handoff: false };
    return { resultado: JSON.stringify(data), handoff: false };
  }

  if (nome === "consultar_avisos_ativos") {
    const { data, error } = await supabase.rpc("ia_consultar_avisos_ativos", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
    });
    if (error) return { resultado: JSON.stringify({ erro: error.message }), handoff: false };
    return { resultado: JSON.stringify(data), handoff: false };
  }

  if (nome === "enviar_midia") {
    const { escolhidas, motivo } = escolherMidias({
      midias,
      alvo: String(input.alvo ?? ""),
      tipo: input.tipo === "video" ? "video" : "foto",
      historico: ctx.historico,
      jaNaFila: fila,
      pediuDeNovo: input.pediu_de_novo === true,
      supabaseUrl,
      situacao: SITUACOES.find((s) => s.id === input.situacao)?.id ?? "pergunta",
      regras,
    });
    fila.push(...escolhidas);
    const aviso = motivo
      ? {
          desligado: "O dono não quer envio nesta situação. Responda só com texto, sem prometer arquivo.",
          perguntar: "Antes, pergunte se o cliente quer ver o vídeo. Se aceitar, envie com situacao pediu.",
          nao_existe: "Não há esse tipo de arquivo para esse alvo. Não prometa enviar.",
          ja_enviado: "Isso já foi enviado nesta conversa. Só reenvie se o cliente pedir de novo (pediu_de_novo=true).",
          limite: "Já há o máximo de arquivos nesta resposta.",
        }[motivo]
      : `${escolhidas.length} arquivo(s) vão logo depois da sua mensagem. Responda em uma frase curta apresentando, sem descrever o que você não sabe sobre a imagem e sem colar links.`;
    return { resultado: JSON.stringify({ ok: !motivo, aviso_para_voce: aviso }), handoff: false };
  }

  if (nome === "consultar_catalogo") {
    const { data, error } = await supabase.rpc("ia_consultar_catalogo", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
      p_busca: input.busca,
    });
    // Preço zero é "não cadastrado": não pode chegar à IA como valor.
    for (const p of (data as { produtos?: { preco?: number | null }[] } | null)?.produtos ?? []) {
      if (!Number(p.preco)) delete p.preco;
    }
    if (error) return { resultado: JSON.stringify({ erro: error.message }), handoff: false };
    return { resultado: JSON.stringify(data), handoff: false };
  }

  if (nome === "solicitar_pagamento_pix") {
    // Cobrança pela conta Asaas do negócio. Quando o cliente pagar, o Asaas avisa e a venda é registrada sozinha.
    const indisponivel = {
      resultado: JSON.stringify({
        erro: "pagamento_indisponivel",
        aviso_para_voce: "O pagamento online não está disponível neste negócio. Explique ao cliente com gentileza e ofereça alternativa (pagar no local, ou chamar um humano).",
      }),
      handoff: false,
    };
    try {
      const valor = Math.round(Number(input.valor_reais) * 100) / 100;
      if (!(valor > 0 && valor <= 100000)) return { resultado: JSON.stringify({ erro: "valor_invalido" }), handoff: false };
      const descricao = String(input.descricao ?? "Pagamento").slice(0, 120);
      // O Pix QR Code do Asaas foi retirado: o robô sempre manda o link, onde o cliente escolhe Pix ou cartão.
      const modo = "link";
      const conta = await lerContaAsaas(ctx.tenantId);
      if (!conta) return indisponivel;

      const r = await criarLinkPagamento(conta, valor, "Pagamento", descricao);
      const asaasId = r.id;
      const url: string | null = r.url;
      const copiaECola: string | null = null;
      const { error } = await supabase.rpc("cobranca_criar", {
        p_secret: secret,
        p_tenant: ctx.tenantId,
        p_contact: ctx.contactId,
        p_professional: null,
        p_appointment: null,
        p_conversation: ctx.conversationId,
        p_itens: [{ product_id: null, nome: descricao, qtd: 1, preco_unit: valor }],
        p_desconto: 0,
        p_valor: valor,
        p_forma: modo,
        p_origem: "robo",
        p_asaas_id: asaasId,
        p_url: url,
        p_pix: copiaECola,
      });
      if (error) {
        console.error("[ia] cobranca_criar falhou", error.message);
        return indisponivel;
      }
      return {
        resultado: JSON.stringify({
          ok: true,
          ...(copiaECola ? { pix_copia_e_cola: copiaECola } : { link_de_pagamento: url }),
          aviso_para_voce: copiaECola
            ? "Mande o código do Pix sozinho numa mensagem, exatamente como veio, e diga para colar no Pix Copia e Cola do banco. Avise que a confirmação é automática."
            : "Mande o link ao cliente e diga que lá ele escolhe Pix ou cartão. Avise que a confirmação é automática.",
        }),
        handoff: false,
      };
    } catch (err) {
      console.error("[ia] pagamento falhou", err);
      return indisponivel;
    }
  }

  return { resultado: "ferramenta desconhecida", handoff: false };
}

// Gera a resposta da IA pro WhatsApp. Executa as ferramentas que o modelo
// chamar (registrar dado de contato, pedir handoff) em loop até ele dar uma
// resposta de texto final, ou até MAX_TOOL_TURNS pra nunca ficar preso.
export async function gerarRespostaWhatsApp(
  ctx: ContextoConversa,
  secret: string,
  supabaseUrl: string,
  anonKey: string,
  imagemAnexada?: { base64: string; mediaType: string },
): Promise<ResultadoIA> {
  // O plano vem do banco (função protegida pelo segredo); se falhar, vale o mais restrito (Essencial).
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const { data: planoDoNegocio } = await createClient(supabaseUrl, anonKey).rpc("bot_plano_do_tenant", {
      p_secret: secret,
      p_tenant_id: ctx.tenantId,
    });
    ctx = { ...ctx, plano: typeof planoDoNegocio === "string" ? planoDoNegocio : "essencial" };
  } catch {
    ctx = { ...ctx, plano: "essencial" };
  }
  // Fotos e vídeos do negócio. Se a consulta falhar, o atendimento segue normalmente, só sem mídia.
  let midias: MidiaDoNegocio[] = [];
  let regras = lerRegras(null);
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const { data } = await createClient(supabaseUrl, anonKey).rpc("ia_midias", { p_secret: secret, p_tenant_id: ctx.tenantId });
    const lido = data as { arquivos?: MidiaDoNegocio[]; regras?: unknown } | null;
    regras = lerRegras(lido?.regras);
    if (lido?.arquivos && algumEnvioLigado(regras)) midias = lido.arquivos;
  } catch (err) {
    console.error("[ia] falha ao ler fotos e vídeos", err);
  }
  const fila: MidiaParaEnviar[] = [];
  // Regras de funil do dono (null = não ligou; segue só o avanço automático).
  const { data: funil } = await (await import("@supabase/supabase-js"))
    .createClient(supabaseUrl, anonKey)
    .rpc("ia_funil_config", { p_secret: secret, p_tenant_id: ctx.tenantId });
  const { data: chamada } = await (await import("@supabase/supabase-js"))
    .createClient(supabaseUrl, anonKey)
    .rpc("ia_regras_chamada", { p_secret: secret, p_tenant_id: ctx.tenantId });
  // Pedidos e orçamentos (aba Vendas e pedidos). Falha aqui nunca derruba o atendimento.
  let vendas: VendasContexto | null = null;
  try {
    const { data } = await (await import("@supabase/supabase-js"))
      .createClient(supabaseUrl, anonKey)
      .rpc("ia_vendas_config", { p_secret: secret, p_tenant_id: ctx.tenantId });
    const lido = data as { config?: unknown; venda_modo?: string; asaas?: boolean; pix?: VendasContexto["pix"] } | null;
    if (lido?.config) {
      vendas = { cfg: lerVendas(lido.config), quem: lido.venda_modo === "auto" || lido.venda_modo === "nao" ? lido.venda_modo : "ok", asaas: Boolean(lido.asaas), pix: lido.pix ?? null };
    }
  } catch (err) {
    console.error("[ia] falha ao ler as regras de vendas", err);
  }
  ctx = { ...ctx, funilAtivo: Boolean(funil), vendas };
  // O que este cliente já tem marcado. Se a consulta falhar, segue sem a lista.
  if (!ctx.simulacao) {
    try {
      const { data } = await (await import("@supabase/supabase-js"))
        .createClient(supabaseUrl, anonKey)
        .rpc("ia_agendamentos_do_cliente", { p_secret: secret, p_tenant_id: ctx.tenantId, p_contact_id: ctx.contactId });
      if (Array.isArray(data)) ctx = { ...ctx, agendamentos: data as AgendamentoMarcado[] };
    } catch (err) {
      console.error("[ia] falha ao ler os horários do cliente", err);
    }
  }
  const { partes, variaveis } = montarSystemPrompt(ctx);
  const modoCache = await lerModoCache(ctx.tenantId, secret, supabaseUrl, anonKey);
  const extras = [
    vendas ? linhasAtendimento(vendas, ctx.contactComoConheceu) : "",
    registraPedidos(vendas) ? linhasPedidos(vendas, ctx.plano) : "",
    funil ? linhasFunil((funil as { venda_modo: string }).venda_modo) : "",
    chamada ? linhasChamada(chamada as RegrasChamada) : "",
    midias.length > 0
      ? `FOTOS E VÍDEOS: envie com a ferramenta enviar_midia, seguindo as regras do dono abaixo. Para a empresa use o alvo "empresa". Linhas do histórico que começam com 📎 são registros automáticos do sistema sobre o que já foi enviado: nunca escreva essas linhas você mesmo; para enviar, use a ferramenta.\nRegras do dono:\n${descreverRegras(regras)}\nFotos e vídeos disponíveis:\n${descreverMidias(midias)}`
      : "",
  ];
  const system = montarSistema(partes, variaveis, extras, usaCache(modoCache, ctx.simulacao));
  // Cliente falou com o robô: sai da primeira etapa do funil (só anda para frente).
  await avancarFunil(ctx, "contato", secret, supabaseUrl, anonKey);

  // Só a visita atual vai para a IA (conversas de dias atrás confundem o atendimento de hoje). Se ela
  // começar por uma mensagem do negócio (ex.: lembrete automático), volta até a última fala do cliente,
  // porque a conversa enviada à IA precisa começar pelo cliente.
  let inicioVisita = ctx.historico.length - separarVisitas(ctx.historico).visitaAtual.length;
  while (inicioVisita > 0 && ctx.historico[inicioVisita].remetente !== "contato") inicioVisita--;
  const messages: ClaudeMessage[] = ctx.historico.slice(inicioVisita).map((m) => ({
    role: m.remetente === "contato" ? "user" : "assistant",
    content: m.conteudo,
  }));

  // A mensagem atual do cliente é sempre a última do histórico (foi
  // inserida antes desse RPC devolver). Se veio com imagem, troca o
  // conteúdo dela por um bloco multimodal — Claude recebe imagem nativo,
  // ao contrário de áudio (que precisa de transcrição antes de chegar aqui).
  if (imagemAnexada) {
    const ultima = messages[messages.length - 1];
    if (ultima?.role === "user") {
      const textoOriginal = typeof ultima.content === "string" ? ultima.content : "";
      ultima.content = [
        { type: "image", source: { type: "base64", media_type: imagemAnexada.mediaType, data: imagemAnexada.base64 } },
        ...(textoOriginal ? ([{ type: "text", text: textoOriginal }] as const) : []),
      ] as ClaudeContentBlock[];
    }
  }

  let handoffSolicitado = false;
  let executouAcao = false;
  let opcoesHorario: Slot[] | undefined;
  // Se a reserva foi feita e o modelo não chegou a responder, a confirmação sai mesmo assim.
  let confirmacaoReserva: string | null = null;

  for (let turno = 0; turno < MAX_TOOL_TURNS; turno++) {
    const resposta = await chamarClaude(system, messages, ctx.plano, midias.length > 0, Boolean(funil), vendas, ctx.tenantId);
    await registrarConsumo(ctx.simulacao ? "simulador" : "atendimento", MODEL, resposta.usage, ctx.tenantId);

    const blocosTexto = resposta.content.filter((b) => b.type === "text") as { type: "text"; text: string }[];
    const blocosFerramenta = resposta.content.filter((b) => b.type === "tool_use") as {
      type: "tool_use";
      id: string;
      name: string;
      input: Record<string, unknown>;
    }[];

    if (blocosFerramenta.length === 0) {
      const texto = blocosTexto.map((b) => b.text).join("\n\n").trim();
      return {
        resposta: texto || "Certo!",
        handoffSolicitado,
        opcoesHorario,
        midias: fila,
        executouAcao,
        propostaPendente: Boolean(opcoesHorario && opcoesHorario.length > 0),
      };
    }

    messages.push({ role: "assistant", content: resposta.content });

    // Executa cada ferramenta que o modelo chamou e devolve o resultado no
    // formato tool_result que a Messages API exige na próxima rodada.
    const toolResults: { type: "tool_result"; tool_use_id: string; content: string }[] = [];
    for (const bloco of blocosFerramenta) {
      const { resultado, handoff, slots, reservaFeita } = await executarFerramenta(
        bloco.name,
        bloco.input,
        ctx,
        secret,
        supabaseUrl,
        anonKey,
        midias,
        regras,
        fila,
      );
      if (handoff) handoffSolicitado = true;
      if (FERRAMENTAS_COM_ACAO.has(bloco.name) && !(bloco.name === "solicitar_atendimento_humano" && !handoff)) executouAcao = true;
      // Só guarda a última lista de horários oferecida; se depois disso o
      // cliente já agendou/remarcou/cancelou, a lista velha não faz mais
      // sentido de reenviar.
      if (slots && slots.length > 0) opcoesHorario = slots;
      if (reservaFeita) {
        opcoesHorario = undefined;
        confirmacaoReserva = textoConfirmacaoReserva(resultado);
      }
      toolResults.push({ type: "tool_result", tool_use_id: bloco.id, content: resultado });
    }

    messages.push({ role: "user", content: toolResults as unknown as ClaudeContentBlock[] });
  }

  if (confirmacaoReserva) {
    return { resposta: confirmacaoReserva, handoffSolicitado, executouAcao, propostaPendente: false, midias: fila };
  }

  return {
    resposta: "Só um instante que já te retorno.",
    executouAcao: true, // passou para a equipe: o aviso ao cliente precisa sair
    handoffSolicitado: true, // não convergiu em MAX_TOOL_TURNS — melhor jogar pra humano do que ficar em loop
    propostaPendente: false,
  };
}

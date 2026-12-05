// A implantação em 5 etapas (ivva Implantação): uma conta só, lida do que já está salvo em cada tela.
// Nada aqui guarda configuração: cada bloco aponta para o mesmo cadastro das telas do menu.
import type { SupabaseClient } from "@supabase/supabase-js";
import { carregarTipoNegocio, TIPOS_NEGOCIO, type TipoNegocio } from "@/lib/tipo-negocio";
import { carregarGuia, type Guia } from "@/lib/guia-robo";
import { resumoHorario, type HorariosSemana } from "@/lib/horario";

export type BlocoId = "tipo" | "diag" | "horario" | "catalogo" | "equipe" | "vendas" | "persona" | "regras" | "base" | "testar" | "avisos" | "whats";

export type Bloco = {
  k: BlocoId;
  etapa: number;
  titulo: string;
  /** o que é, quando ainda não foi feito */
  sobre: string;
  /** resumo de uma linha, quando já foi feito */
  resumo: string;
  min: number;
  feito: boolean;
  /** a tela completa do menu, para "Ajustes avançados" */
  tela?: { href: string; nome: string };
  /** guia de Vídeos de ajuda */
  video: string;
};

/** objetivo: o que se faz; ajusta: o que muda no sistema; importa: por que é importante (uma frase cada). */
export type Etapa = { n: number; titulo: string; sobre: string; objetivo: string; ajusta: string; importa: string; blocos: Bloco[] };

export type Implantacao = {
  etapas: Etapa[];
  blocos: Bloco[];
  atual: Bloco | null;
  pct: number;
  faltaMin: number;
  tipo: TipoNegocio;
  tipoEscolhido: boolean;
  guia: Guia;
  horarios: HorariosSemana | null;
  itens: { total: number; comFoto: number; semPreco: number };
  whatsappAtivo: boolean;
  testou: boolean;
  avisosQuem: "todos" | "dono";
  aparelhosComAviso: number;
  diagnostico: { enviado: boolean; prioridade: string | null };
  nomeAssistente: string | null;
};

type Marcas = { testou_em?: string; avisos_em?: string; avisos_quem?: "todos" | "dono" };

export async function carregarImplantacao(supabase: SupabaseClient): Promise<Implantacao> {
  const [tipoInfo, guia, { data: tenant }, { data: diag }, { data: itens }, { data: fotos }, { count: profissionais }, { data: bot }, { data: conta }, { data: aparelhosRpc }] =
    await Promise.all([
      carregarTipoNegocio(supabase),
      carregarGuia(supabase),
      supabase.from("tenants").select("horarios_semana, identidade_assistente, implantacao").maybeSingle(),
      supabase.rpc("diagnostico_meu"),
      supabase.from("products").select("id, preco").eq("ativo", true).neq("tipo", "insumo").limit(2000),
      supabase.from("midias").select("product_id").eq("tipo", "foto").not("product_id", "is", null).limit(4000),
      supabase.from("professionals").select("id", { count: "exact", head: true }),
      supabase.from("bot_settings").select("vendas_config, venda_modo, updated_at, atende_modo").maybeSingle(),
      supabase.from("whatsapp_accounts").select("status").maybeSingle(),
      supabase.rpc("implantacao_aparelhos"),
    ]);

  const { tipo, escolhido } = tipoInfo;
  const servicos = tipo !== "produtos";
  const id = (tenant?.identidade_assistente ?? {}) as { nome_assistente?: string; tom?: string };
  const marcas = ((tenant as { implantacao?: Marcas } | null)?.implantacao ?? {}) as Marcas;
  const horarios = (tenant?.horarios_semana as HorariosSemana | null) ?? null;
  const d = (diag ?? null) as { enviado?: boolean; respostas?: { prioridades?: unknown } } | null;
  const prioridade = Array.isArray(d?.respostas?.prioridades) && typeof d.respostas.prioridades[0] === "string" ? (d.respostas.prioridades[0] as string) : null;
  const comFotoIds = new Set((fotos ?? []).map((f) => f.product_id as string));
  const lista = (itens ?? []) as { id: string; preco: number | null }[];
  const comPreco = lista.filter((i) => Number(i.preco) > 0).length;
  const whatsappAtivo = conta?.status === "ativo";
  const passoGuia = (pid: string) => guia.passos.find((p) => p.id === pid);
  const endereco = Boolean(passoGuia("endereco")?.feito);
  const essenciaisBase = guia.passos.filter((p) => p.essencial);
  const baseFeitos = essenciaisBase.filter((p) => p.feito).length;
  const pctBase = Math.round((guia.passos.filter((p) => p.feito).length / Math.max(1, guia.passos.length)) * 100);
  const nomeTipo = TIPOS_NEGOCIO.find((t) => t.id === tipo)?.nome ?? "";
  const avisosQuem = marcas.avisos_quem === "dono" ? "dono" : "todos";
  // Antes da migração existir, a função falha e conta como zero.
  const aparelhos = typeof aparelhosRpc === "number" ? aparelhosRpc : 0;

  const todos: (Bloco | null)[] = [
    {
      k: "tipo", etapa: 1, titulo: "O que o seu negócio faz", min: 1, video: "boas-vindas",
      sobre: "Escolha na capa acima. Muda catálogo, agenda, robô e números.",
      feito: escolhido, resumo: nomeTipo,
    },
    {
      k: "diag", etapa: 2, titulo: "Diagnóstico do negócio", min: 3, video: "boas-vindas",
      sobre: "5 etapas curtas. Mostra o ponto de partida e organiza a implantação pelas suas prioridades.",
      feito: Boolean(d?.enviado), resumo: prioridade ? `Prioridade: ${prioridade}` : "Enviado",
    },
    {
      k: "horario", etapa: 2, titulo: "Endereço e horário", min: 3, video: "agenda",
      sobre: "O horário fica só aqui. Agenda, robô e Ivva leem daqui.",
      feito: Boolean(horarios) && endereco, resumo: horarios ? resumoHorario(horarios) : "Horário a definir",
      tela: { href: "/calendario", nome: "Calendário" },
    },
    {
      k: "catalogo", etapa: 3, titulo: tipo === "servicos" ? "Seus serviços" : "Catálogo: o que você vende", min: 6, video: "catalogo",
      sobre: "Com foto e preço. O robô só fala o preço que estiver aqui.",
      feito: comPreco > 0,
      resumo: `${lista.length} ${lista.length === 1 ? "item" : "itens"} · ${lista.filter((i) => comFotoIds.has(i.id)).length} com foto · ${lista.length - comPreco} sem preço`,
      tela: { href: "/catalogo", nome: "Catálogo" },
    },
    servicos
      ? {
          k: "equipe", etapa: 3, titulo: "Quem atende", min: 2, video: "agenda",
          sobre: "Você e quem mais atende. O robô só marca horário de quem está na agenda.",
          feito: (profissionais ?? 0) > 0, resumo: `${profissionais ?? 0} ${(profissionais ?? 0) === 1 ? "pessoa" : "pessoas"} na agenda`,
          tela: { href: "/calendario", nome: "Calendário" },
        }
      : null,
    {
      k: "vendas", etapa: 3, titulo: "Como você vende", min: 3, video: "receber-pagamentos",
      sobre: tipo === "servicos" ? "Quem aprova o horário, cancelamento, sinal e como o cliente paga." : "Quem fecha a venda, entrega ou retirada e como o cliente paga.",
      feito: Boolean(bot?.vendas_config), resumo: "Configurado",
      tela: { href: "/robo/vendas", nome: "Vendas e pedidos" },
    },
    {
      k: "persona", etapa: 4, titulo: "Personalidade", min: 3, video: "robo",
      sobre: "Nome, tom de voz, voz dos áudios e regras específicas.",
      feito: Boolean(id.nome_assistente?.trim() && id.tom?.trim()), resumo: id.nome_assistente ? `${id.nome_assistente} · ${(id.tom ?? "").slice(0, 60)}` : "",
      tela: { href: "/robo", nome: "Jeito de atender" },
    },
    {
      k: "regras", etapa: 4, titulo: "Regras do robô", min: 2, video: "robo",
      sobre: "Quando ele atende, quando chama você e o que pergunta ao cliente.",
      feito: Boolean(bot?.updated_at),
      resumo: bot?.atende_modo === "fora" ? "Atende fora do seu horário" : bot?.atende_modo === "dentro" ? "Atende no seu horário" : "Atende 24 horas",
      tela: { href: "/robo/regras", nome: "Regras do robô" },
    },
    {
      k: "base", etapa: 4, titulo: "Base de conhecimento", min: 4, video: "base-conhecimento",
      sobre: "O que já foi preenchido aparece pronto. Falta só o que é só seu.",
      feito: baseFeitos === essenciaisBase.length, resumo: `Essencial ${baseFeitos} de ${essenciaisBase.length} · ${pctBase}% de tudo`,
      tela: { href: "/base-conhecimento", nome: "Base de conhecimento" },
    },
    {
      k: "testar", etapa: 5, titulo: "Testar como cliente", min: 3, video: "calibrar",
      sobre: "Pergunte como um cliente. Cada resposta mostra de onde veio.",
      // Quem já atende de verdade pelo WhatsApp já passou desta fase.
      feito: Boolean(marcas.testou_em) || whatsappAtivo, resumo: "Testado",
      tela: { href: "/robo/simulador", nome: "Testar o robô" },
    },
    {
      k: "avisos", etapa: 5, titulo: "Equipe e avisos no celular", min: 2, video: "conta",
      sobre: "Quem recebe o aviso quando o robô chama uma pessoa ou chega pedido para aprovar.",
      feito: Boolean(marcas.avisos_em) || aparelhos > 0,
      resumo: `${avisosQuem === "dono" ? "Só o dono recebe" : "Todos da equipe recebem"} · ${aparelhos > 0 ? `${aparelhos} ${aparelhos === 1 ? "aparelho" : "aparelhos"} com aviso` : "nenhum aparelho com aviso"}`,
      tela: { href: "/equipe", nome: "Equipe" },
    },
    {
      k: "whats", etapa: 5, titulo: "Conectar e ligar", min: 4, video: "canais",
      sobre: "Número do negócio, teste real pelo seu celular e robô ligado.",
      feito: whatsappAtivo, resumo: "WhatsApp conectado",
      tela: { href: "/canais", nome: "WhatsApp e canais" },
    },
  ];
  const blocos = todos.filter((b): b is Bloco => b !== null);

  const etapas: Etapa[] = [
    {
      n: 1,
      titulo: "O que o seu negócio faz",
      sobre: "Serviços, produtos ou os dois.",
      objetivo: "Dizer ao sistema se você vende serviços, produtos ou os dois.",
      ajusta: "Muda os nomes das telas, o catálogo, a agenda, o funil e o jeito do robô atender.",
      importa: "É a base: tudo o que vem depois se adapta a esta escolha.",
    },
    {
      n: 2,
      titulo: "Seu negócio",
      sobre: "O diagnóstico e o único lugar do endereço e do horário.",
      objetivo: "Mostrar o seu ponto de partida e dizer onde e quando você atende.",
      ajusta: "A agenda só oferece horários dentro do seu horário, e o robô passa o endereço e o horário certos.",
      importa: "Sem isso o robô pode marcar fora de hora ou dizer que está fechado quando está aberto.",
    },
    {
      n: 3,
      titulo: "O que você vende",
      sobre: servicos ? "Catálogo com foto e preço, quem atende e como você vende." : "Catálogo com foto e preço e como você vende.",
      objetivo: servicos ? "Cadastrar com foto e preço o que você vende, quem atende e como fecha a venda." : "Cadastrar com foto e preço o que você vende e como fecha a venda.",
      ajusta: "O robô só fala o preço e só marca horário com o que estiver cadastrado aqui.",
      importa: "É o que gera venda: o cliente pergunta preço e quer marcar na hora.",
    },
    {
      n: 4,
      titulo: "Seu robô",
      sobre: "Personalidade, regras e o que ele sabe responder.",
      objetivo: "Dar ao robô um jeito de falar, regras e tudo o que ele precisa saber do seu negócio.",
      ajusta: "Define o que o robô responde, quando ele chama você e o que pergunta ao cliente.",
      importa: "É a cara do seu atendimento: o cliente sente a diferença em cada resposta.",
    },
    {
      n: 5,
      titulo: "Ligar",
      sobre: "Testar como cliente, combinar quem recebe os avisos e só então conectar o WhatsApp.",
      objetivo: "Testar como cliente, combinar quem recebe os avisos e conectar o WhatsApp.",
      ajusta: "O robô passa a atender os seus clientes de verdade, e a equipe recebe os avisos no celular.",
      importa: "É quando o robô começa a trabalhar por você, inclusive fora do horário.",
    },
  ].map((e) => ({ ...e, blocos: blocos.filter((b) => b.etapa === e.n) }));

  const feitos = blocos.filter((b) => b.feito);
  return {
    etapas,
    blocos,
    atual: blocos.find((b) => !b.feito) ?? null,
    pct: Math.round((feitos.length / blocos.length) * 100),
    faltaMin: blocos.filter((b) => !b.feito).reduce((s, b) => s + b.min, 0),
    tipo,
    tipoEscolhido: escolhido,
    guia,
    horarios,
    itens: { total: lista.length, comFoto: lista.filter((i) => comFotoIds.has(i.id)).length, semPreco: lista.length - comPreco },
    whatsappAtivo,
    testou: Boolean(marcas.testou_em),
    avisosQuem,
    aparelhosComAviso: aparelhos,
    diagnostico: { enviado: Boolean(d?.enviado), prioridade },
    nomeAssistente: id.nome_assistente?.trim() || null,
  };
}

export { linkBloco } from "@/lib/implantacao-link";

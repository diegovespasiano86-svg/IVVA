import { registrarConsumo } from "@/lib/consumo-ia";
import { CAMPOS, comparar, formatar, rotuloMes, type AnaliseMensal, type DadosEvolucao } from "@/lib/evolucao";

const lista = { type: "array", items: { type: "string" } };

/** Diagnóstico do mês (IVVA Estúdio): gerado só quando a equipe da ivva clica. Resposta em formato garantido. */
export async function gerarAnaliseMensal(d: DadosEvolucao): Promise<AnaliseMensal> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("IA não configurada");
  const modelo = process.env.ANTHROPIC_MODEL_BARATO ?? "claude-haiku-5-5";
  const { zero, linhas } = comparar(d.fotos);
  const texto = [
    `Negócio: ${d.negocio.nome}. Plano: ${d.negocio.plano ?? "?"}. Ponto de partida: ${zero ? zero.referencia : "não informado"}.`,
    "Números informados (antes -> hoje):",
    ...CAMPOS.map((c) => {
      const l = linhas.find((x) => x.campo.id === c.id)!;
      return `- ${c.rotulo}: ${formatar(l.antes, c.formato)} -> ${formatar(l.hoje, c.formato)}`;
    }),
    "Registrado pela ivva por mês (conversas, contatos novos, agendamentos, mensagens automáticas, vendas, avaliações):",
    ...(d.meses ?? []).map((m) => `- ${rotuloMes(m.mes)}: ${m.conversas}, ${m.contatos}, ${m.agendamentos}, ${m.automacoes}, R$ ${m.vendas}, ${m.avaliacoes}`),
    "Respostas do diagnóstico:",
    JSON.stringify(d.respostas ?? {}),
  ].join("\n");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: modelo,
      max_tokens: 2500,
      system:
        "Você é consultor da ivva e prepara o diagnóstico mensal de um negócio para o time. Português do Brasil, frases curtas. Nunca invente números: use só os dados recebidos e diga o que falta. Não atribua à ivva um resultado que os dados não mostram.",
      tools: [
        {
          name: "diagnostico_do_mes",
          description: "Registra o diagnóstico do mês.",
          input_schema: {
            type: "object",
            properties: { resumo: { type: "string" }, avancos: lista, atencao: lista, plano_do_mes: lista, faltam_dados: lista },
            required: ["resumo", "avancos", "atencao", "plano_do_mes", "faltam_dados"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "diagnostico_do_mes" },
      messages: [{ role: "user", content: texto }],
    }),
    signal: AbortSignal.timeout(55_000),
  });
  if (!res.ok) throw new Error(`IA respondeu ${res.status}`);
  const corpo = (await res.json()) as { content?: { type: string; input?: AnaliseMensal }[]; usage?: import("@/lib/consumo-ia").UsoIA };
  await registrarConsumo("diagnostico", modelo, corpo.usage, d.negocio.id);
  const r = corpo.content?.find((c) => c.type === "tool_use")?.input;
  if (!r?.resumo) throw new Error("diagnóstico incompleto");
  return r;
}

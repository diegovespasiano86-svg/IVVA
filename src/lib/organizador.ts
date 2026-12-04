// A Ivva lê o texto (ou PDF) do dono e separa em personalidade, regras, horários, catálogo, equipe e base.
// Mesmo padrão de lib/ai.ts: fetch direto na Messages API. A resposta vem por ferramenta (formato garantido).
import { dividirEmPartes, juntarPlanos, normalizarPlano, type Plano } from "@/lib/organizador-plano";
import { registrarConsumo } from "@/lib/consumo-ia";

const ANTHROPIC_API = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5";

const SYSTEM = `Você organiza o material que o dono de um negócio enviou para configurar o atendente de WhatsApp dele. Separe cada informação no campo certo chamando a ferramenta registrar_informacoes.

Regras:
- Use somente o que está no material. Nunca invente, complete ou deduza preço, horário, prazo, nome ou política.
- Não perca informação: tudo que for útil para atender e vender precisa aparecer em algum campo.
- Deixe de fora o que não ajuda o atendente: anotações internas, rascunhos, conversas soltas, textos repetidos, cabeçalhos e rodapés, índices, números de página, termos jurídicos genéricos e assuntos que não são do negócio.
- O material pode ser só uma parte de um documento maior: registre o que estiver nesta parte, sem comentar o que falta.
- assistente: nome de quem atende, tom de voz, horário de atendimento humano e antecedência mínima para agendar (em horas). Preencha apenas o que o dono definiu.
- regras: instruções sobre COMO o atendente deve agir (como se apresentar, o que perguntar, o que nunca fazer, quando chamar uma pessoa). Uma instrução por item, completa, escrita como ordem ao atendente.
- horarios: dias e horas de funcionamento ou de agendamento do negócio, um por dia (1=segunda ... 7=domingo), formato HH:MM. Se houver intervalo, use a primeira abertura e o último fechamento e descreva o intervalo em um fato. Prazos de pedido ou rotas de entrega não são horário: viram fato.
- itens: cada serviço ou produto que o negócio oferece. preco somente quando houver um valor único e claro em reais (faixa de preço, "a partir de" ou preço por condição: deixe sem preco e escreva um fato). duracao em minutos só para serviços.
- equipe: nomes de pessoas do negócio que atendem clientes com hora marcada.
- fatos: frases curtas e autocontidas com o restante (endereço, contato, pagamento, entrega, políticas, promoções, perguntas frequentes, história, detalhes de produtos), cada uma na categoria certa.
- naoPreenchido: somente campos que APARECEM escritos no material e estão em branco (ex.: "[preencher]", "a definir"), descritos em poucas palavras. Assunto que o material nem menciona não entra aqui. Nunca transforme um campo em branco em fato, regra ou item.
- Escreva em português do Brasil.`;

const FERRAMENTA = {
  name: "registrar_informacoes",
  description: "Registra as informações do negócio já separadas por campo.",
  input_schema: {
    type: "object",
    properties: {
      assistente: {
        type: "object",
        properties: {
          nome: { type: "string" },
          tom: { type: "string" },
          horarioHumano: { type: "string" },
          antecedenciaHoras: { type: "number" },
        },
      },
      regras: { type: "array", items: { type: "string" } },
      horarios: {
        type: "array",
        items: {
          type: "object",
          properties: { dia: { type: "integer" }, abre: { type: "string" }, fecha: { type: "string" } },
          required: ["dia", "abre", "fecha"],
        },
      },
      itens: {
        type: "array",
        items: {
          type: "object",
          properties: {
            nome: { type: "string" },
            tipo: { type: "string", enum: ["servico", "venda"] },
            preco: { type: "number" },
            duracao: { type: "integer" },
            categoria: { type: "string" },
          },
          required: ["nome", "tipo"],
        },
      },
      equipe: { type: "array", items: { type: "string" } },
      fatos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            categoria: { type: "string", enum: ["servicos", "horarios", "pagamento", "politicas", "promocoes", "equipe", "faq", "outros"] },
            texto: { type: "string" },
          },
          required: ["categoria", "texto"],
        },
      },
      naoPreenchido: { type: "array", items: { type: "string" } },
    },
    required: ["regras", "horarios", "itens", "equipe", "fatos", "naoPreenchido"],
  },
};

type Bloco = { type: "text"; text: string } | { type: "document"; source: { type: "base64"; media_type: string; data: string } };

async function lerParte(content: Bloco[]): Promise<{ plano: Plano; truncado: boolean }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("IA não configurada (falta ANTHROPIC_API_KEY)");

  const res = await fetch(ANTHROPIC_API, {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8192,
      thinking: { type: "disabled" },
      system: SYSTEM,
      tools: [FERRAMENTA],
      tool_choice: { type: "tool", name: FERRAMENTA.name },
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(55_000),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "Falha ao ler o conteúdo");
  await registrarConsumo("organizar", MODEL, data.usage);
  const uso = ((data.content ?? []) as { type: string; input?: unknown }[]).find((b) => b.type === "tool_use");
  if (!uso) throw new Error("A IA não devolveu as informações organizadas");
  return { plano: normalizarPlano(uso.input), truncado: data.stop_reason === "max_tokens" };
}

/** `pergunta`: quando o dono está respondendo a uma dica da Ivva, para entender respostas curtas ("Ana"). */
export async function organizarInformacoes(entrada: { texto?: string; pdfBase64?: string; pergunta?: string }): Promise<{ plano: Plano; truncado: boolean }> {
  const contexto: Bloco[] = entrada.pergunta
    ? [{ type: "text", text: `O dono está respondendo a esta pergunta; interprete a resposta nesse contexto: "${entrada.pergunta}"` }]
    : [];

  const pedidos: Bloco[][] = [];
  if (entrada.pdfBase64) {
    pedidos.push([{ type: "document", source: { type: "base64", media_type: "application/pdf", data: entrada.pdfBase64 } }]);
  }
  for (const parte of dividirEmPartes(entrada.texto?.trim() ?? "")) {
    pedidos.push([...contexto, { type: "text", text: `<material>\n${parte}\n</material>` }]);
  }
  if (pedidos.length === 0) return { plano: normalizarPlano({}), truncado: false };

  const lidas = await Promise.all(pedidos.map(lerParte));
  return { plano: juntarPlanos(lidas.map((l) => l.plano)), truncado: lidas.some((l) => l.truncado) };
}

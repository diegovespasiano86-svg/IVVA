import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { registrarConsumo } from "@/lib/consumo-ia";
import { CONVERSAS_POR_PLANO, FOLGA_PERCENTUAL } from "@/lib/planos";
import { COLUNAS, FONTES, GRAFICOS, NOME_FONTE, OPERADORES, PERIODOS_SPEC, normalizarSpec, type Resultado, type Spec } from "@/lib/relatorio-spec";

const API = "https://api.anthropic.com/v1/messages";

/** Mesma regra das outras telas com IA: desconta da franquia do negócio (1 conversa a cada 5 usos). */
async function liberar(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.rpc("ia_preenchimento_consumir", { p_limites: CONVERSAS_POR_PLANO, p_folga_pct: FOLGA_PERCENTUAL });
  if (error) {
    console.error("[relatorio-ia] contagem", error.message);
    return "Não consegui usar a Ivva agora. Tente de novo em instantes.";
  }
  if (!(data as { permitido?: boolean } | null)?.permitido) return "As conversas do seu plano acabaram. Veja Minha assinatura para comprar um pacote.";
  return null;
}

const SISTEMA = `Você é a Ivva e monta relatórios para o dono de um pequeno negócio brasileiro. O dono escreve o pedido em português e você devolve SÓ o pedido estruturado, chamando a ferramenta montar_relatorio.
Regras:
- Use apenas as áreas e colunas listadas na ferramenta. Nunca invente coluna.
- "agrupar" serve para perguntas de "quantos por…", "por mês/serviço/origem/fase". Para valores em reais, agrupe e some a coluna de valor.
- Para listas ("quais clientes…"), não agrupe e escolha as colunas úteis.
- Filtros comparam o texto exato da coluna. Para situação use os valores: conversas = "Com o robô", "Com atendente", "Encerrada"; agendamentos = "Agendado", "Concluído", "Cancelado".
- O título é curto e em português simples, sem jargão.
- Se o pedido não tiver relação com os dados do negócio, escolha a área mais próxima e título que deixe claro o que foi mostrado.`;

export async function pedirRelatorio(supabase: SupabaseClient, pedido: string): Promise<{ spec?: Spec; erro?: string }> {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) return { erro: "A Ivva não está configurada no momento." };
  const bloqueio = await liberar(supabase);
  if (bloqueio) return { erro: bloqueio };

  const modelo = process.env.ANTHROPIC_MODEL_BARATO ?? "claude-haiku-5-5";
  const areas = FONTES.map((f) => `- ${f} (${NOME_FONTE[f]}): colunas ${COLUNAS[f].todas.join(" | ")}; numéricas: ${COLUNAS[f].numericas.join(", ") || "nenhuma"}`).join("\n");
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: modelo,
        max_tokens: 700,
        system: `${SISTEMA}\n\nÁreas disponíveis:\n${areas}`,
        tools: [
          {
            name: "montar_relatorio",
            description: "Monta o relatório pedido.",
            input_schema: {
              type: "object",
              properties: {
                titulo: { type: "string" },
                fonte: { type: "string", enum: [...FONTES] },
                periodo: { type: "string", enum: [...PERIODOS_SPEC], description: "7d, 30d, 90d ou mes (este mês)" },
                filtros: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: { campo: { type: "string" }, op: { type: "string", enum: [...OPERADORES] }, valor: { type: "string" } },
                    required: ["campo", "op"],
                  },
                },
                colunas: { type: "array", items: { type: "string" } },
                agrupar: { type: "string", description: "Coluna para agrupar, ou vazio" },
                somar: { type: "string", description: "Coluna numérica a somar em cada grupo, ou vazio para contar" },
                grafico: { type: "string", enum: [...GRAFICOS] },
              },
              required: ["titulo", "fonte", "periodo"],
            },
          },
        ],
        tool_choice: { type: "tool", name: "montar_relatorio" },
        messages: [{ role: "user", content: pedido.slice(0, 600) }],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const r = await res.json();
    if (!res.ok) {
      console.error("[relatorio-ia] API", r?.error);
      return { erro: "A Ivva não respondeu agora. Tente de novo." };
    }
    await registrarConsumo("relatorio_pedido", modelo, r.usage);
    const uso = ((r.content ?? []) as { type: string; input?: unknown }[]).find((b) => b.type === "tool_use");
    if (!uso) return { erro: "Não consegui montar esse relatório. Tente descrever de outro jeito." };
    try {
      return { spec: normalizarSpec(uso.input) };
    } catch (e) {
      return { erro: e instanceof Error ? e.message : "Não consegui montar esse relatório." };
    }
  } catch (err) {
    console.error("[relatorio-ia]", err);
    return { erro: "A Ivva não respondeu agora. Tente de novo." };
  }
}

/** Explica em linguagem simples o que o relatório mostra. Recebe só o resultado já calculado, nunca a base inteira. */
export async function explicarRelatorio(supabase: SupabaseClient, spec: Spec, res: Resultado): Promise<{ texto?: string; erro?: string }> {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) return { erro: "A Ivva não está configurada no momento." };
  const bloqueio = await liberar(supabase);
  if (bloqueio) return { erro: bloqueio };
  const modelo = process.env.ANTHROPIC_MODEL_BARATO ?? "claude-haiku-5-5";
  const dados = (res.grupos ?? res.linhas.slice(0, 15).map((l) => ({ rotulo: l.join(" | "), valor: 1 })))
    .slice(0, 12)
    .map((g) => `${g.rotulo}: ${g.valor}`)
    .join("\n");
  try {
    const r = await fetch(API, {
      method: "POST",
      headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: modelo,
        max_tokens: 400,
        system:
          "Você é a Ivva. Explique para o dono de um pequeno negócio, em português simples e em até 4 frases curtas, o que este relatório mostra e uma ação prática. Use só os números recebidos; se faltar dado, diga. Não invente.",
        messages: [{ role: "user", content: `Relatório: ${spec.titulo}\nTotal de registros: ${res.total}\n${dados}`.slice(0, 4000) }],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const j = await r.json();
    if (!r.ok) return { erro: "A Ivva não respondeu agora. Tente de novo." };
    await registrarConsumo("relatorio_explicar", modelo, j.usage);
    const texto = ((j.content ?? []) as { type: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
    return texto ? { texto } : { erro: "A Ivva não escreveu nada. Tente de novo." };
  } catch {
    return { erro: "A Ivva não respondeu agora. Tente de novo." };
  }
}

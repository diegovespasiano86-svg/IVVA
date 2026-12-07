"use client";

import Link from "next/link";

import { startTransition, useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CHAVE_TEXTO_COLADO, TEXTO_PARA_ORGANIZAR } from "../base-conhecimento/evento-organizar";
import { atualizarIdentidadeAssistente } from "./actions";
import EscolhaVoz from "./escolha-voz";
import { vozDoNegocio } from "@/lib/vozes";
import { lerQuebraGelo } from "@/lib/quebra-gelo";

type Identidade = {
  nome_assistente?: string;
  tom?: string;
  regras?: string[];
  horario_atendimento?: string;
  voz?: string;
  voz_timbre?: string;
  quebra_gelo?: { ativo?: boolean; mensagens?: number };
} | null;

const PRESETS_TOM = [
  {
    key: "descontraido",
    label: "Descontraído",
    tom: "descontraído e animado, com emojis moderados — como um amigo que trabalha ali",
    exemplo: "Oi! Tudo certo? Bora marcar esse corte? 😄",
  },
  {
    key: "premium",
    label: "Premium / sofisticado",
    tom: "elegante, formal e atencioso, sem gírias — trata o cliente com cerimônia",
    exemplo: "Olá, seja bem-vindo(a). Será um prazer recebê-lo(a). Qual horário lhe atende melhor?",
  },
  {
    key: "direto",
    label: "Direto ao ponto",
    tom: "direto e objetivo, sem enrolação — poucas palavras, resolve rápido",
    exemplo: "Oi! Qual serviço e que horário você quer?",
  },
  {
    key: "acolhedor",
    label: "Acolhedor / cuidadoso",
    tom: "acolhedor e paciente, sem pressa — bom pra clínica, estética ou saúde",
    exemplo: "Oi, tudo bem? Estou aqui pra te ajudar com o que precisar, sem pressa.",
  },
] as const;

const TOM_PADRAO = "cordial, direto e natural — nada robótico";
const EXEMPLO_PADRAO = "Oi! Tudo bem? Me conta o que você precisa que eu já vejo os horários 🙂";

export default function AssistantForm({
  identidade,
  antecedenciaHoras = 0,
  horarioNegocio = null,
  linkHorario = "/calendario",
}: {
  identidade: Identidade;
  antecedenciaHoras?: number;
  /** o horário único do negócio, já resumido (Endereço e horário) */
  horarioNegocio?: string | null;
  linkHorario?: string;
}) {
  const [error, formAction, pending] = useActionState(
    atualizarIdentidadeAssistente,
    undefined,
  );

  const [tom, setTom] = useState(identidade?.tom ?? "");
  const [colado, setColado] = useState("");
  const qg = lerQuebraGelo(identidade?.quebra_gelo);
  const [qgAtivo, setQgAtivo] = useState(qg.ativo);
  const router = useRouter();

  // O preview mostra o exemplo do preset cujo texto de tom bate com o que
  // está no campo agora — assim ele acompanha tanto o clique num preset
  // quanto uma edição manual que volte a coincidir com um deles. Sem
  // preset batendo, cai no exemplo padrão (sempre tem algo pra mostrar).
  const presetAtivo = useMemo(
    () => PRESETS_TOM.find((p) => p.tom === tom),
    [tom],
  );

  return (
    // Envio manual: com `action`, o React limpa o formulário mesmo quando dá erro e o dono perde o que colou.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => formAction(dados));
      }}
      className="flex flex-col gap-3"
    >
      <div>
        <label htmlFor="nome_assistente" className="!mb-1">
          Nome de quem atende
        </label>
        <input
          id="nome_assistente"
          name="nome_assistente"
          defaultValue={identidade?.nome_assistente ?? ""}
          placeholder="Ex: Ana"
          className="input"
        />
      </div>

      <div>
        <label className="!mb-1">Tom de voz</label>
        <div className="grid grid-cols-2 gap-2">
          {PRESETS_TOM.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setTom(p.tom)}
              className={`rounded-[10px] border px-3 py-2.5 text-left transition-colors ${
                presetAtivo?.key === p.key
                  ? "border-purple bg-purple/5"
                  : "border-border hover:border-ink/25"
              }`}
            >
              <p
                className={`text-[12.5px] font-bold ${presetAtivo?.key === p.key ? "text-purple" : "text-ink"}`}
              >
                {p.label}
              </p>
              <p className="mt-1 text-[11.5px] italic leading-snug text-ink-faint">
                &ldquo;{p.exemplo}&rdquo;
              </p>
            </button>
          ))}
        </div>

        <textarea
          id="tom"
          name="tom"
          rows={2}
          value={tom}
          onChange={(e) => setTom(e.target.value)}
          placeholder={TOM_PADRAO}
          className="mt-2 w-full resize-none rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]"
        />
        <p className="mt-1 text-[11px] text-ink-faint">
          Escolher um card só preenche o campo — pode editar o texto
          livremente depois.
        </p>

        <div className="mt-2 rounded-[10px] bg-surface-soft px-3.5 py-3">
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">
            Assim vai soar:
          </p>
          <p className="text-[13px] italic text-ink-soft">
            &ldquo;{presetAtivo?.exemplo ?? EXEMPLO_PADRAO}&rdquo;
          </p>
        </div>
      </div>

      <div className="rounded-[10px] border border-border px-3.5 py-3">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" name="quebra_gelo_ativo" checked={qgAtivo} onChange={(e) => setQgAtivo(e.target.checked)} className="mt-1 h-4 w-4 accent-[#7c5cff]" />
          <span>
            <b className="block text-[13.5px]">Quebra-gelo: começar a conversa de um jeito humano</b>
            <small className="text-[12.5px] text-ink-soft">
              Em vez de ir direto ao assunto, o robô comenta com carinho de onde a pessoa fala (pelo DDD no WhatsApp e pela região no site). Exemplo: &ldquo;Pelo seu DDD, parece que você é do Rio de Janeiro. Cidade maravilhosa! Deve ser ótimo morar por aí, né?&rdquo;
            </small>
          </span>
        </label>
        <div className={`mt-2.5 pl-7 ${qgAtivo ? "" : "opacity-50"}`}>
          <label htmlFor="quebra_gelo_msgs" className="!mb-1 text-[12.5px]">
            Quantas mensagens de quebra-gelo antes de entrar no assunto
          </label>
          <select id="quebra_gelo_msgs" name="quebra_gelo_msgs" defaultValue={String(qg.mensagens)} className="select !w-auto">
            <option value="1">1 mensagem</option>
            <option value="2">2 mensagens</option>
            <option value="3">3 mensagens</option>
          </select>
          <p className="mt-1 text-[11.5px] text-ink-faint">
            Se a pessoa já chegar com um pedido, o robô responde ao pedido e faz só um comentário curto. Com reclamação ou urgência, ele pula o quebra-gelo. É um palpite pelo estado: se errar, o robô acolhe e segue.
          </p>
        </div>
      </div>

      {/* O horário mora num lugar só (Endereço e horário). Ao salvar aqui, o texto antigo deste campo deixa de existir. */}
      <div className="rounded-[10px] border border-border px-3.5 py-2.5">
        <p className="text-[12.5px] font-bold">Horário de atendimento</p>
        <p className="text-[12.5px] text-ink-soft">
          {horarioNegocio ?? "Ainda não definido"} · vem de Endereço e horário.{" "}
          <Link href={linkHorario} className="font-bold text-purple">
            editar
          </Link>
        </p>
        {identidade?.horario_atendimento?.trim() && (
          <p className="mt-1 text-[11.5px] text-ink-faint">
            Texto antigo deste campo: “{identidade.horario_atendimento}”. Ele deixa de valer quando você salvar: o robô passa a usar só o horário acima.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="antecedencia_minima_horas" className="!mb-1">
          Antecedência mínima para agendar (em horas)
        </label>
        <input
          id="antecedencia_minima_horas"
          name="antecedencia_minima_horas"
          type="number"
          min={0}
          max={720}
          defaultValue={antecedenciaHoras}
          placeholder="0"
          className="input"
        />
        <p className="mt-1 text-[11.5px] text-ink-faint">
          A ivva só oferece e só marca horários a partir de tantas horas depois da conversa. Ex.: 24 = nada antes de 24 horas.
          0 = sem antecedência mínima.
        </p>
      </div>

      <div>
        <label className="!mb-1">Voz do assistente (nas respostas em áudio)</label>
        <EscolhaVoz inicial={vozDoNegocio(identidade)} />
      </div>

      <div>
        <label htmlFor="regras" className="!mb-1">
          Regras específicas (uma por linha)
        </label>
        <textarea
          id="regras"
          name="regras"
          rows={4}
          defaultValue={(identidade?.regras ?? []).join("\n")}
          placeholder={"Nunca prometer desconto sem confirmar com o dono\nSempre perguntar o nome na primeira mensagem"}
          className="textarea"
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (t.length > TEXTO_PARA_ORGANIZAR) setColado(t);
          }}
        />
        {colado && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-purple/30 bg-purple/5 px-3.5 py-2.5">
            <p className="text-[12.5px]">Você colou um texto grande. A Ivva pode separar regras, horários, serviços e preços, cada um no lugar certo.</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                sessionStorage.setItem(CHAVE_TEXTO_COLADO, colado);
                router.push("/base-conhecimento");
              }}
            >
              Separar com a Ivva
            </button>
          </div>
        )}
      </div>

      {error === "ok" ? (
        <p role="status" className="text-[12.5px] font-semibold text-teal">Personalidade salva.</p>
      ) : (
        error && <p className="text-[12.5px] font-semibold text-coral">{error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="btn justify-center bg-ink py-2.5 text-[13px] text-white disabled:opacity-60"
      >
        {pending ? "Salvando…" : "Salvar personalidade"}
      </button>
    </form>
  );
}

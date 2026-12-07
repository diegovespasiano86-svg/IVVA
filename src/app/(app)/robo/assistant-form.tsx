"use client";

import Link from "next/link";

import { startTransition, useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CHAVE_TEXTO_COLADO, TEXTO_PARA_ORGANIZAR } from "../base-conhecimento/evento-organizar";
import { atualizarIdentidadeAssistente } from "./actions";
import EscolhaVoz from "./escolha-voz";
import { vozDoNegocio } from "@/lib/vozes";
import { lerQuebraGelo, TONS_QUEBRA_GELO, UF, type TomQuebraGelo } from "@/lib/quebra-gelo";
import { MODELOS, conversaExemplo, modeloDoTom, type Modelo } from "@/lib/modelos-personalidade";

type Identidade = {
  nome_assistente?: string;
  tom?: string;
  regras?: string[];
  horario_atendimento?: string;
  voz?: string;
  voz_timbre?: string;
  quebra_gelo?: { ativo?: boolean; mensagens?: number; tom?: TomQuebraGelo };
} | null;

const TOM_PADRAO = "cordial, direto e natural — nada robótico";

export default function AssistantForm({
  identidade,
  antecedenciaHoras = 0,
  horarioNegocio = null,
  linkHorario = "/calendario",
  negocio = "",
}: {
  identidade: Identidade;
  antecedenciaHoras?: number;
  /** o horário único do negócio, já resumido (Endereço e horário) */
  horarioNegocio?: string | null;
  linkHorario?: string;
  /** nome do negócio, só para o exemplo */
  negocio?: string;
}) {
  const [error, formAction, pending] = useActionState(
    atualizarIdentidadeAssistente,
    undefined,
  );

  const [tom, setTom] = useState(identidade?.tom ?? "");
  const [colado, setColado] = useState("");
  const qg = lerQuebraGelo(identidade?.quebra_gelo);
  const [qgAtivo, setQgAtivo] = useState(qg.ativo);
  const [qgN, setQgN] = useState<1 | 2 | 3>(qg.mensagens);
  const [qgTom, setQgTom] = useState<TomQuebraGelo>(qg.tom);
  const [nome, setNome] = useState(identidade?.nome_assistente ?? "");
  const [regrasTxt, setRegrasTxt] = useState((identidade?.regras ?? []).join("\n"));
  const [uf, setUf] = useState("MG");
  const router = useRouter();

  // O modelo escolhido é o que tem exatamente o tom que está no campo agora.
  const modeloAtivo = useMemo(() => modeloDoTom(tom), [tom]);
  const exemplo = useMemo(
    () => conversaExemplo({ modelo: modeloAtivo, nome, negocio, ativo: qgAtivo, mensagens: qgN, tomQg: qgTom, uf }),
    [modeloAtivo, nome, negocio, qgAtivo, qgN, qgTom, uf],
  );
  const regrasAtuais = regrasTxt.split("\n").map((r) => r.trim()).filter(Boolean);
  const regrasFaltando = (modeloAtivo?.regras ?? []).filter((r) => !regrasAtuais.includes(r));

  function escolherModelo(m: Modelo) {
    setTom(m.tom);
    setQgAtivo(m.quebraGelo.ativo);
    setQgN(m.quebraGelo.mensagens);
    setQgTom(m.quebraGelo.tom);
  }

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
          onChange={(e) => setNome(e.target.value)}
          placeholder="Ex: Ana"
          className="input"
        />
      </div>

      <div>
        <label className="!mb-1">Modelo de personalidade</label>
        <p className="mb-2 text-[12px] text-ink-soft">Escolha um jeito de atender. Ele preenche o tom de voz e o quebra-gelo, e você pode mudar tudo depois.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {MODELOS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => escolherModelo(m)}
              aria-pressed={modeloAtivo?.id === m.id}
              className={`rounded-[10px] border px-3 py-2.5 text-left transition-colors ${modeloAtivo?.id === m.id ? "border-purple bg-purple/5" : "border-border hover:border-ink/25"}`}
            >
              <p className={`text-[13px] font-bold ${modeloAtivo?.id === m.id ? "text-purple" : "text-ink"}`}>{m.nome}</p>
              <p className="text-[11.5px] font-semibold text-ink-soft">{m.para}</p>
              <p className="mt-1 text-[11.5px] italic leading-snug text-ink-faint">&ldquo;{m.assunto.replace(/\{nome\}|\{negocio\}/g, "")}&rdquo;</p>
            </button>
          ))}
        </div>

        <label htmlFor="tom" className="!mb-1 mt-3">Tom de voz (você pode ajustar o texto)</label>
        <textarea
          id="tom"
          name="tom"
          rows={2}
          value={tom}
          onChange={(e) => setTom(e.target.value)}
          placeholder={TOM_PADRAO}
          className="w-full resize-none rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]"
        />
        {regrasFaltando.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-surface-soft px-3.5 py-2.5">
            <p className="text-[12.5px]">Este modelo sugere {regrasFaltando.length} {regrasFaltando.length === 1 ? "regra" : "regras"} para o robô seguir.</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRegrasTxt([...regrasAtuais, ...regrasFaltando].join("\n"))}>
              Adicionar às regras
            </button>
          </div>
        )}
      </div>

      <div className="rounded-[10px] border border-border px-3.5 py-3">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" name="quebra_gelo_ativo" checked={qgAtivo} onChange={(e) => setQgAtivo(e.target.checked)} className="mt-1 h-4 w-4 accent-[#7c5cff]" />
          <span>
            <b className="block text-[13.5px]">Quebra-gelo: começar a conversa de um jeito humano</b>
            <small className="text-[12.5px] text-ink-soft">
              Em vez de ir direto ao assunto, o robô comenta com carinho de onde a pessoa fala (pelo DDD no WhatsApp e pela região no site). É um palpite pelo estado: se errar, o robô acolhe e segue.
            </small>
          </span>
        </label>
        <div className={`mt-3 flex flex-col gap-3 pl-7 ${qgAtivo ? "" : "pointer-events-none opacity-50"}`}>
          <div>
            <p className="mb-1 text-[12.5px] font-bold">Jeito do quebra-gelo</p>
            <div className="flex flex-wrap gap-2">
              {TONS_QUEBRA_GELO.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setQgTom(t.id)}
                  aria-pressed={qgTom === t.id}
                  className={`rounded-full border px-3 py-1.5 text-[12.5px] font-bold ${qgTom === t.id ? "border-purple bg-purple/5 text-purple" : "border-border text-ink hover:border-ink/25"}`}
                >
                  {t.nome}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11.5px] italic text-ink-faint">&ldquo;{TONS_QUEBRA_GELO.find((t) => t.id === qgTom)?.exemplo}&rdquo;</p>
          </div>
          <div>
            <p className="mb-1 text-[12.5px] font-bold">Quantas mensagens de quebra-gelo antes de entrar no assunto</p>
            <div className="flex gap-2">
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setQgN(n)}
                  aria-pressed={qgN === n}
                  className={`rounded-full border px-4 py-1.5 text-[12.5px] font-bold ${qgN === n ? "border-purple bg-purple/5 text-purple" : "border-border text-ink hover:border-ink/25"}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11.5px] text-ink-faint">
              Se a pessoa já chegar com um pedido, o robô responde ao pedido e faz só um comentário curto. Com reclamação ou urgência, ele pula o quebra-gelo.
            </p>
          </div>
        </div>
        <input type="hidden" name="quebra_gelo_msgs" value={qgN} />
        <input type="hidden" name="quebra_gelo_tom" value={qgTom} />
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
          value={regrasTxt}
          onChange={(e) => setRegrasTxt(e.target.value)}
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

      <div className="rounded-[10px] border border-border bg-surface-soft px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] font-bold">Assim fica o atendimento</p>
          <label className="flex items-center gap-2 text-[12px] font-semibold text-ink-soft">
            Cliente de
            <select value={uf} onChange={(e) => setUf(e.target.value)} className="select !w-auto !py-1 text-[12.5px]">
              {Object.entries(UF).map(([sigla, l]) => (
                <option key={sigla} value={sigla}>{l.nome}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-2 flex flex-col gap-1.5" aria-label="Exemplo de conversa">
          {exemplo.map((m, i) => (
            <p key={i} className={`max-w-[88%] rounded-2xl px-3 py-1.5 text-[13px] leading-snug ${m.de === "robo" ? "self-start bg-white text-[#1a1726] shadow-sm" : "self-end bg-[#d9fdd3] text-[#1a1726]"}`}>
              {m.texto}
            </p>
          ))}
        </div>
        <p className="mt-2 text-[11.5px] text-ink-faint">
          Exemplo ilustrativo, para você escolher. A resposta real é escrita pela IA na hora, com o seu nome, a sua base e o seu tom.{" "}
          <Link href="/robo/simulador" className="font-bold text-purple">Testar com a IA de verdade</Link>
        </p>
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

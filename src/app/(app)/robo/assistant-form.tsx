"use client";

import Link from "next/link";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { CHAVE_TEXTO_COLADO, TEXTO_PARA_ORGANIZAR } from "../base-conhecimento/evento-organizar";
import { atualizarIdentidadeAssistente } from "./actions";
import EscolhaVoz from "./escolha-voz";
import { vozDoNegocio } from "@/lib/vozes";
import { lerQuebraGelo, TONS_QUEBRA_GELO, UF, type TomQuebraGelo } from "@/lib/quebra-gelo";
import { conversaExemplo } from "@/lib/quebra-gelo-exemplo";
import { aplicarNome, exemploDoGrupo, GRUPOS, lerEstilo, type Estilo, type GrupoId } from "@/lib/estilo-robo";

type Identidade = {
  nome_assistente?: string;
  tom?: string;
  regras?: string[];
  horario_atendimento?: string;
  voz?: string;
  voz_timbre?: string;
  quebra_gelo?: { ativo?: boolean; mensagens?: number; tom?: TomQuebraGelo };
  estilo?: unknown;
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

type Foco = GrupoId | "tom" | "quebra_gelo";

const CHIP = "rounded-full border px-3 py-1.5 text-[12.5px] font-bold";
const chip = (ativo: boolean) => `${CHIP} ${ativo ? "border-purple bg-purple/5 text-purple" : "border-border text-ink hover:border-ink/25"}`;

function Secao({ titulo, sub, children }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[10px] border border-border px-3.5 py-3">
      <p className="text-[13.5px] font-bold">{titulo}</p>
      {sub && <p className="text-[12px] text-ink-faint">{sub}</p>}
      <div className="mt-2 flex flex-col gap-3">{children}</div>
    </section>
  );
}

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
  const [error, formAction, pending] = useActionState(atualizarIdentidadeAssistente, undefined);

  const [tom, setTom] = useState(identidade?.tom ?? "");
  const [colado, setColado] = useState("");
  const router = useRouter();
  const [qg, setQg] = useState(lerQuebraGelo(identidade?.quebra_gelo));
  const [est, setEst] = useState<Estilo>(lerEstilo(identidade?.estilo));
  const [nome, setNome] = useState(identidade?.nome_assistente ?? "");
  const [uf, setUf] = useState("MG");
  const [foco, setFoco] = useState<Foco>("tom");

  // O preview mostra o exemplo do preset cujo texto de tom bate com o que está no campo agora.
  const presetAtivo = useMemo(() => PRESETS_TOM.find((p) => p.tom === tom), [tom]);

  function escolher(g: GrupoId, id: string) {
    setEst((a) => {
      const novo = { ...a };
      if (novo[g] === id) delete novo[g];
      else novo[g] = id;
      return novo;
    });
    setFoco(g);
  }

  /** Um grupo de botões: clicar de novo na opção escolhida tira a escolha (sem escolha, o robô usa o jeito padrão). */
  function botoes(g: GrupoId) {
    return (
      <div key={g}>
        <p className="mb-1 text-[12.5px] font-bold">{GRUPOS[g].titulo}</p>
        <div className="flex flex-wrap gap-2">
          {GRUPOS[g].opcoes.map((o) => (
            <button key={o.id} type="button" aria-pressed={est[g] === o.id} onClick={() => escolher(g, o.id)} className={chip(est[g] === o.id)}>
              {o.nome}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Uma conversa só, na ordem em que um atendimento acontece. Cada escolha entra no seu passo e as de estilo
  // (emojis, formalidade, nome) mudam a forma de TODAS as falas do robô, para o dono ver como fica na prática.
  const blocos = useMemo(() => {
    const ORDEM: GrupoId[] = ["formalidade", "emoji", "tamanho", "humor", "iniciativa", "nome_uso", "tratamento", "preco", "produto_fala", "produto_explica", "fechamento", "complemento", "despedida", "pos_venda", "pos_venda_voltar"];
    const out: { id: Foco; titulo: string; msgs: { de: "cliente" | "robo"; texto: string }[] }[] = [];
    if (presetAtivo || foco === "tom") out.push({ id: "tom", titulo: "Tom de voz", msgs: [{ de: "robo", texto: presetAtivo?.exemplo ?? EXEMPLO_PADRAO }] });
    if (qg.ativo || foco === "quebra_gelo") out.push({ id: "quebra_gelo", titulo: "Quebra-gelo", msgs: conversaExemplo({ nome, negocio, ativo: qg.ativo, mensagens: qg.mensagens, tom: qg.tom, uf }) });
    else out.push({ id: "saudacao", titulo: "Saudação", msgs: exemploDoGrupo("saudacao", est.saudacao) });
    for (const g of ORDEM) {
      if (est[g] || foco === g) out.push({ id: g, titulo: GRUPOS[g].titulo, msgs: exemploDoGrupo(g, est[g]) });
    }
    const emoji = /[\p{Extended_Pictographic}️]/gu;
    const nomeCliente = aplicarNome("{nome}", "Maria Souza", est.tratamento);
    let primeiraFala = true;
    return out.map((b) => ({
      ...b,
      msgs: b.msgs.map((m) => {
        if (m.de !== "robo") return m;
        let t = m.texto;
        if (est.emoji === "nenhum") t = t.replace(emoji, "").replace(/\s+([!?.,])/g, "$1").trim();
        else if (est.emoji === "muitos" && !new RegExp(emoji.source, "u").test(t)) t += " 😊";
        if (est.formalidade === "formal") t = t.replace(/^Oi!?\s*/, "Olá. ");
        if (est.formalidade === "informal") t = t.replace(/^Olá[.!]?\s*/, "Oi! ");
        const usaNome = nomeCliente && ((est.nome_uso === "sempre") || (est.nome_uso === "inicio" && primeiraFala));
        if (usaNome && !t.includes(nomeCliente)) t = `${nomeCliente}, ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
        primeiraFala = false;
        return { ...m, texto: t };
      }),
    }));
  }, [foco, presetAtivo, nome, negocio, qg, uf, est]);
  const painel = useRef<HTMLDivElement>(null);
  const coluna = useRef<HTMLElement>(null);
  // O cartão da página tem um filtro de desfoque, que faz "fixed" virar "solto". No computador o quadro sai do cartão (portal) e fica fixo na tela.
  const [pos, setPos] = useState<{ left: number } | null>(null);
  useEffect(() => {
    const medir = () => {
      const r = coluna.current?.getBoundingClientRect();
      setPos(r && window.innerWidth >= 1024 ? { left: Math.round(r.left) } : null);
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);
  useEffect(() => {
    const el = painel.current?.querySelector<HTMLElement>(`[data-bloco="${foco}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [foco, est, qg, tom]);
  const nEscolhas = Object.keys(est).length;

  return (
    // Envio manual: com `action`, o React limpa o formulário mesmo quando dá erro e o dono perde o que colou.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        dados.set("estilo", JSON.stringify(est));
        startTransition(() => formAction(dados));
      }}
      className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px]"
    >
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <label htmlFor="nome_assistente" className="!mb-1">
            Nome de quem atende
          </label>
          <input id="nome_assistente" name="nome_assistente" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Ana" className="input" />
        </div>

        <Secao titulo="Tom de voz" sub="Escolha um ponto de partida ou escreva do seu jeito, e ajuste com os botões.">
          <div className="grid grid-cols-2 gap-2">
            {PRESETS_TOM.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  setTom(p.tom);
                  setFoco("tom");
                }}
                className={`rounded-[10px] border px-3 py-2.5 text-left transition-colors ${presetAtivo?.key === p.key ? "border-purple bg-purple/5" : "border-border hover:border-ink/25"}`}
              >
                <p className={`text-[12.5px] font-bold ${presetAtivo?.key === p.key ? "text-purple" : "text-ink"}`}>{p.label}</p>
                <p className="mt-1 text-[11.5px] italic leading-snug text-ink-faint">&ldquo;{p.exemplo}&rdquo;</p>
              </button>
            ))}
          </div>
          <textarea
            id="tom"
            name="tom"
            rows={2}
            value={tom}
            onFocus={() => setFoco("tom")}
            onChange={(e) => setTom(e.target.value)}
            placeholder={TOM_PADRAO}
            className="w-full resize-none rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]"
          />
          {(["formalidade", "emoji", "tamanho", "humor", "iniciativa"] as const).map(botoes)}
        </Secao>

        <Secao titulo="Quebra-gelo" sub="O robô começa a conversa de um jeito humano, em vez de ir direto ao assunto. Só vale para números novos.">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              name="quebra_gelo_ativo"
              checked={qg.ativo}
              onChange={(e) => {
                setQg({ ...qg, ativo: e.target.checked });
                setFoco("quebra_gelo");
              }}
              className="mt-1 h-4 w-4 accent-[#7c5cff]"
            />
            <span>
              <b className="block text-[13px]">Mencionar o estado e fazer uma brincadeira na primeira mensagem</b>
              <small className="text-[12px] text-ink-soft">Usa o DDD no WhatsApp e a região no site. É um palpite pelo estado: se errar, o robô acolhe e segue. Desmarcado, o robô começa direto.</small>
            </span>
          </label>
          <div className={`flex flex-col gap-3 pl-7 ${qg.ativo ? "" : "pointer-events-none opacity-50"}`}>
            <div>
              <p className="mb-1 text-[12.5px] font-bold">Jeito do quebra-gelo</p>
              <div className="flex flex-wrap gap-2">
                {TONS_QUEBRA_GELO.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={qg.tom === t.id}
                    onClick={() => {
                      setQg({ ...qg, tom: t.id });
                      setFoco("quebra_gelo");
                    }}
                    className={chip(qg.tom === t.id)}
                  >
                    {t.nome}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-[12.5px] font-bold">Quantas mensagens de quebra-gelo antes de entrar no assunto</p>
              <div className="flex gap-2">
                {([1, 2, 3] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={qg.mensagens === n}
                    onClick={() => {
                      setQg({ ...qg, mensagens: n });
                      setFoco("quebra_gelo");
                    }}
                    className={`${chip(qg.mensagens === n)} px-4`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11.5px] text-ink-faint">Se a pessoa já chegar com um pedido, o robô responde ao pedido e faz só um comentário curto. Com reclamação ou urgência, ele pula o quebra-gelo.</p>
            </div>
          </div>
          <input type="hidden" name="quebra_gelo_msgs" value={qg.mensagens} />
          <input type="hidden" name="quebra_gelo_tom" value={qg.tom} />
        </Secao>

        <Secao titulo="Relacionamento com o cliente" sub="Vale na conversa, no pós-venda e nas mensagens automáticas.">
          {(["saudacao", "nome_uso", "tratamento", "despedida"] as const).map(botoes)}
        </Secao>

        <Secao titulo="Comercial" sub="Como o robô conduz até a venda ou o agendamento.">
          {(["fechamento", "preco", "complemento"] as const).map(botoes)}
        </Secao>

        <Secao titulo="Marketing" sub="Como o robô fala e explica do produto.">
          {(["produto_fala", "produto_explica"] as const).map(botoes)}
          <Link href="/midias" className="text-[12.5px] font-bold text-purple">
            Escolher quando mandar foto do produto e vídeo da empresa →
          </Link>
        </Secao>

        <Secao titulo="Pós-venda" sub="O jeito do robô depois da compra. Vale para a conversa e para o texto padrão do pós-venda; a mensagem que você mesmo escreveu em Automações continua valendo.">
          {(["pos_venda", "pos_venda_voltar"] as const).map(botoes)}
        </Secao>

        {nEscolhas > 0 && (
          <button
            type="button"
            onClick={() => {
              setEst({});
              setFoco("tom");
            }}
            className="self-start text-[12.5px] font-bold text-ink-soft underline"
          >
            Limpar todas as escolhas de jeito ({nEscolhas})
          </button>
        )}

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
          <input id="antecedencia_minima_horas" name="antecedencia_minima_horas" type="number" min={0} max={720} defaultValue={antecedenciaHoras} placeholder="0" className="input" />
          <p className="mt-1 text-[11.5px] text-ink-faint">
            A ivva só oferece e só marca horários a partir de tantas horas depois da conversa. Ex.: 24 = nada antes de 24 horas. 0 = sem antecedência mínima.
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

        <button type="submit" disabled={pending} className="btn justify-center bg-ink py-2.5 text-[13px] text-white disabled:opacity-60">
          {pending ? "Salvando…" : "Salvar personalidade"}
        </button>
      </div>

      {/* A página rola dentro de um contêiner que impede o "sticky": no computador o quadro fica fixo e acompanha a rolagem. */}
      <aside ref={coluna} aria-label="Exemplo de como fica">
        {(() => {
          const quadro = (
        <div ref={painel} style={pos ? { position: "fixed", top: 76, left: pos.left, width: 330, maxHeight: "calc(100vh - 96px)", overflow: "auto", zIndex: 5 } : undefined} className="flex flex-col gap-1.5 rounded-[12px] bg-surface-soft p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Assim fica</p>
          <p className="text-[11.5px] text-ink-faint">A conversa vai ganhando personalidade conforme você escolhe.</p>
          {foco === "quebra_gelo" && (
            <label className="flex items-center gap-2 text-[12px] font-semibold text-ink-soft">
              Cliente de
              <select value={uf} onChange={(e) => setUf(e.target.value)} className="select !w-auto !py-1 text-[12.5px]">
                {Object.entries(UF).map(([sigla, l]) => (
                  <option key={sigla} value={sigla}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {blocos.length === 0 && <p className="rounded-2xl bg-white px-3 py-1.5 text-[13px] text-[#1a1726] shadow-sm">{EXEMPLO_PADRAO}</p>}
          {blocos.map((b) => (
            <div key={b.id} data-bloco={b.id} className={`flex flex-col gap-1.5 rounded-[10px] p-1.5 transition-colors ${b.id === foco ? "bg-purple/10 ring-1 ring-purple/40" : ""}`}>
              <p className="text-[10.5px] font-bold uppercase tracking-wide text-purple">{b.titulo}</p>
              {b.msgs.map((m, i) => (
                <p key={i} className={`max-w-[92%] rounded-2xl px-3 py-1.5 text-[13px] leading-snug ${m.de === "robo" ? "self-start bg-white text-[#1a1726] shadow-sm" : "self-end bg-[#d9fdd3] text-[#1a1726]"}`}>
                  {m.texto}
                </p>
              ))}
            </div>
          ))}
          <p className="mt-1 text-[11.5px] text-ink-faint">
            Exemplo ilustrativo, que muda conforme você clica. A resposta real é escrita pela IA na hora, com o seu nome, a sua base e o seu tom.{" "}
            <Link href="/robo/simulador" className="font-bold text-purple">Testar com a IA de verdade</Link>
          </p>
        </div>
          );
          return pos ? createPortal(quadro, document.body) : quadro;
        })()}
      </aside>
    </form>
  );
}

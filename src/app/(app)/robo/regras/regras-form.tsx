"use client";

import { startTransition, useActionState, useState } from "react";
import { TONS_QUEBRA_GELO } from "@/lib/quebra-gelo";
import { duracao, emUnidade, FATOR, type UnidadeRetorno } from "@/lib/regra-retorno";
import { salvarRegras } from "./actions";
import Funil, { regrasIniciais, type Estagio, type VendaModo } from "./funil";
import EstiloSecoes from "./estilo-secoes";
import { type Estilo } from "@/lib/estilo-robo";
import QuebraGeloSecao, { type EstadoQuebraGelo } from "./quebra-gelo-secao";
import { Atendimento, Chama, Encerramento, Horario, maisInicial, Resgate, type Mais } from "./mais";

type Salvo = {
  volta_modo?: string;
  volta_minutos?: number;
  coletar_nome?: boolean;
  coletar_origem?: boolean;
  pedir_email_primeiro_contato?: boolean;
  pedir_instagram_primeiro_contato?: boolean;
  usa_empresa?: boolean;
  funil_regras?: Record<string, string> | null;
  venda_modo?: string;
} | null;

const OPCAO = "flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5 text-[13px] font-semibold has-[:checked]:border-purple has-[:checked]:bg-purple/5";
const CAIXA = "grid gap-4 lg:grid-cols-2";

function Fala({ quem, minha, children }: { quem: string; minha?: boolean; children: React.ReactNode }) {
  return (
    <div className={`max-w-[88%] rounded-[10px] border border-border px-3 py-1.5 text-[13px] ${minha ? "self-end bg-purple/10" : "self-start bg-surface"}`}>
      <span className="block text-[11px] font-bold text-ink-faint">{quem}</span>
      {children}
    </div>
  );
}

const Aviso = ({ children }: { children: React.ReactNode }) => <p className="self-center text-center text-[11.5px] text-ink-faint">{children}</p>;

/** Horário do exemplo: soma minutos a partir das 14:00. */
function horaDepois(minutos: number) {
  const t = 14 * 60 + minutos;
  const dias = Math.floor(t / 1440);
  const h = `${String(Math.floor((t % 1440) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  return dias === 0 ? h : `${dias === 1 ? "No dia seguinte" : `${dias} dias depois`}, ${h}`;
}

/** Pontos de partida: só preenchem a tela, nada vale antes de salvar. */
const MODELOS: { nome: string; volta: [string, number]; venda: VendaModo; mais: Partial<Mais> }[] = [
  { nome: "Robô faz quase tudo", volta: ["tempo", 15], venda: "auto", mais: { atende_modo: "sempre", chama_reclama: true, chama_desconto: false, chama_naosabe: true, resgate_ativo: true, resgate_escopo: "qualquer", resgate_toques: 2, enc_ativo: true } },
  { nome: "Dividimos (recomendado)", volta: ["tempo", 30], venda: "ok", mais: { atende_modo: "sempre", chama_reclama: true, chama_desconto: true, chama_naosabe: true, resgate_ativo: true, resgate_escopo: "proposta", resgate_toques: 2, enc_ativo: true } },
  { nome: "Eu no comando", volta: ["manual", 30], venda: "nao", mais: { atende_modo: "fora", chama_reclama: true, chama_desconto: true, chama_naosabe: true, resgate_ativo: false, enc_ativo: false } },
];

export default function RegrasForm({
  salvo,
  estagios,
  agenda,
  horarioNegocio = null,
  linkHorario = "/calendario",
  quebraGelo,
  estilo,
  assistente = "",
  negocio = "",
}: {
  salvo: Salvo;
  estagios: Estagio[];
  agenda: { de: string; ate: string; dias: number[] };
  /** o horário do negócio, já resumido; com ele, o robô segue esse horário (o único lugar do horário) */
  horarioNegocio?: string | null;
  linkHorario?: string;
  quebraGelo: EstadoQuebraGelo;
  estilo: Estilo;
  assistente?: string;
  negocio?: string;
}) {
  const [resultado, acao, salvando] = useActionState(salvarRegras, undefined);
  const inicial = emUnidade(salvo?.volta_minutos ?? 30);
  const [modo, setModo] = useState(salvo?.volta_modo === "tempo" ? "tempo" : "manual");
  const [n, setN] = useState(String(inicial.n));
  const [unidade, setUnidade] = useState<UnidadeRetorno>(inicial.unidade);
  const [d, setD] = useState({
    coletar_nome: salvo?.coletar_nome ?? true,
    coletar_origem: salvo?.coletar_origem ?? true,
    pedir_email: salvo?.pedir_email_primeiro_contato ?? false,
    pedir_instagram: salvo?.pedir_instagram_primeiro_contato ?? false,
    usa_empresa: salvo?.usa_empresa ?? false,
  });
  const [qg, setQg] = useState<EstadoQuebraGelo>(quebraGelo);
  const [est, setEst] = useState<Estilo>(estilo);
  const [funilAtivo, setFunilAtivo] = useState(Boolean(salvo?.funil_regras));
  const [venda, setVenda] = useState<VendaModo>((salvo?.venda_modo as VendaModo) ?? "ok");
  const [regras, setRegras] = useState(() => regrasIniciais(estagios, salvo?.funil_regras));
  const [mais, setMais] = useState(() => maisInicial(salvo as Record<string, unknown> | null, agenda));
  const mudar = (m: Partial<Mais>) => setMais((a) => ({ ...a, ...m }));
  const [modelo, setModelo] = useState("");
  function usarModelo(m: (typeof MODELOS)[number]) {
    setModelo(m.nome);
    setModo(m.volta[0]);
    setN(String(m.volta[1]));
    setUnidade("minutos");
    setVenda(m.venda);
    setFunilAtivo(true);
    mudar(m.mais);
  }
  const numero = Math.max(1, Math.round(Number(n) || 1));
  const minutos = numero * FATOR[unidade];

  const dados: [keyof typeof d, string, string, string][] = [
    ["coletar_nome", "Nome e sobrenome", "Desmarcado: usa o nome do perfil do WhatsApp.", "Pra deixar seu cadastro certinho, qual é o seu nome e sobrenome?"],
    ["usa_empresa", "Atendo empresas: perguntar o nome da empresa", "Só quando a pessoa fala por uma empresa.", "É para alguma empresa? Qual o nome?"],
    ["coletar_origem", "Como conheceu o seu negócio", "Perguntado depois de resolver o primeiro pedido.", "E como você conheceu a gente?"],
    ["pedir_email", "E-mail", "", "Qual é o seu melhor e-mail?"],
    ["pedir_instagram", "Instagram", "", "Qual é o seu Instagram?"],
  ];
  const ficha = [d.pedir_email && "E-mail: maria@exemplo.com", d.pedir_instagram && "Instagram: @maria.souza", d.coletar_origem && "Como conheceu: Instagram"].filter(Boolean) as string[];

  const chamados = ["pede uma pessoa", mais.chama_reclama && "reclama", mais.chama_desconto && "pede desconto", mais.chama_naosabe && "faz uma pergunta que ele não sabe"].filter(Boolean);
  const resumo = [
    mais.atende_modo === "sempre"
      ? "Atende 24 horas."
      : horarioNegocio
        ? `Atende ${mais.atende_modo === "fora" ? "só fora" : "só dentro"} do seu horário (${horarioNegocio}).`
        : `Atende ${mais.atende_modo === "fora" ? "fora" : "dentro"} do horário das ${mais.atende_de} às ${mais.atende_ate}, nos dias marcados.`,
    `Chama você quando o cliente ${chamados.join(", ")}${mais.chama_palavras.trim() ? " ou usa suas palavras" : ""}.`,
    mais.resgate_ativo
      ? `Resgate: ${mais.resgate_toques} mensagem(ns), a 1ª após ${mais.resgate_min} minutos, das ${mais.resgate_de}h às ${mais.resgate_ate}h, ${mais.resgate_escopo === "proposta" ? "só com horário ou proposta pendente" : "em qualquer conversa parada"}.`
      : "Não manda resgate.",
    mais.enc_ativo ? "Pergunta se pode encerrar e avisa antes de encerrar." : "Não manda mensagens de encerramento.",
    modo === "tempo"
      ? `Depois que você atende, o robô volta quando o cliente escrever após ${duracao(numero, unidade)} sem resposta sua, ou quando você clicar em Robô.`
      : "Depois que você atende, o robô só volta quando você clicar em Robô na conversa.",
    `Guarda no CRM: telefone, ${d.coletar_nome ? "nome e sobrenome" : "nome do WhatsApp"}${d.usa_empresa ? ", empresa" : ""}${d.coletar_origem ? ", como conheceu" : ""}${d.pedir_email ? ", e-mail" : ""}${d.pedir_instagram ? ", Instagram" : ""}.`,
    qg.ativo ? `Começa a conversa com ${qg.mensagens === 1 ? "1 mensagem" : `${qg.mensagens} mensagens`} de quebra-gelo, no jeito ${TONS_QUEBRA_GELO.find((t) => t.id === qg.tom)?.nome.toLowerCase()}.` : "Vai direto ao assunto, sem quebra-gelo.",
    funilAtivo
      ? `${{ ok: "O robô vende e você confirma cada venda", auto: "O robô vende e marca a venda sozinho", nao: "O robô não vende: passa o cliente para você" }[venda]}. Os cartões andam pelas suas regras.`
      : "Funil no automático: primeira mensagem na 2ª coluna e horário marcado na última.",
  ];

  return (
    // Envio manual: com `action`, o React limparia as escolhas depois de salvar.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        f.set("mais", JSON.stringify(mais));
        f.set("estilo", JSON.stringify(est));
        startTransition(() => acao(f));
      }}
      className="flex max-w-[980px] flex-col gap-4"
    >
      <section className="card px-5 py-4">
        <p className="mb-2 text-[13px] font-bold">Comece por um modelo pronto (depois ajuste o que quiser)</p>
        <div className="flex flex-wrap gap-2">
          {MODELOS.map((m) => (
            <button key={m.nome} type="button" aria-pressed={modelo === m.nome} onClick={() => usarModelo(m)} className={`btn btn-sm ${modelo === m.nome ? "btn-primary" : "btn-secondary"}`}>
              {m.nome}
            </button>
          ))}
        </div>
      </section>

      <Horario v={mais} mudar={mudar} horarioNegocio={horarioNegocio} linkHorario={linkHorario} />
      <Chama v={mais} mudar={mudar} />

      <section className="card px-5 py-4">
        <p className="text-[15px] font-bold">3. Depois que você entra na conversa, quando o robô volta?</p>
        <p className="mb-3 text-[12.5px] text-ink-faint">Veja ao lado um exemplo do que vai acontecer.</p>
        <div className={CAIXA}>
          <div className="flex flex-col gap-2">
            <label className={OPCAO}>
              <input type="radio" name="volta_modo" value="manual" checked={modo === "manual"} onChange={() => setModo("manual")} className="mt-1 accent-[var(--purple)]" />
              Só quando eu passar para ele
            </label>
            <label className={OPCAO}>
              <input type="radio" name="volta_modo" value="tempo" checked={modo === "tempo"} onChange={() => setModo("tempo")} className="mt-1 accent-[var(--purple)]" />
              Quando eu ficar sem escrever por um tempo
            </label>
            <div className={`flex flex-wrap items-center gap-2 text-[13px] ${modo === "tempo" ? "" : "hidden"}`}>
              Voltar depois de
              <input name="volta_n" type="number" min={1} max={999} value={n} onChange={(e) => setN(e.target.value)} aria-label="Quantidade" className="input !w-24" />
              <select name="volta_unidade" value={unidade} onChange={(e) => setUnidade(e.target.value as UnidadeRetorno)} aria-label="Unidade de tempo" className="select !w-auto">
                <option value="minutos">minutos</option>
                <option value="horas">horas</option>
                <option value="dias">dias</option>
              </select>
            </div>
            <div className="rounded-[10px] border border-teal/40 bg-teal/10 px-3.5 py-2.5 text-[12.5px]">
              💬 <b>Como passar para o robô:</b> na Caixa de atendimento, abra a conversa e clique em <b>Robô</b>, no topo. Para assumir de volta, clique em <b>Você</b>.
            </div>
            <p className="text-[11.5px] text-ink-faint">Conversas paradas há quase 24 horas são encerradas, e a próxima já começa com o robô. Clientes com estrela continuam só com você.</p>
            {modo === "tempo" && (
              <label className={OPCAO}>
                <input type="checkbox" checked={mais.nunca_voltar_reclamacao} onChange={(e) => mudar({ nunca_voltar_reclamacao: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
                Em reclamação, o robô nunca volta sozinho
              </label>
            )}
          </div>
          <div className="flex flex-col gap-1.5 rounded-[12px] bg-surface-soft p-3">
            <Fala quem="14:00 · Você" minha>Prontinho, qualquer coisa me chama.</Fala>
            <Aviso>{modo === "manual" ? "Você clica em Robô no topo da conversa" : `${duracao(numero, unidade)} sem você escrever`}</Aviso>
            <Fala quem={`${horaDepois(modo === "manual" ? 20 : minutos + 15)} · Cliente`}>Vocês abrem sábado?</Fala>
            <Fala quem="Robô" minha>Abrimos sim! Posso te ajudar com mais alguma coisa?</Fala>
          </div>
        </div>
      </section>

      <section className="card px-5 py-4">
        <p className="text-[15px] font-bold">4. O que o robô pergunta e guarda?</p>
        <p className="mb-3 text-[12.5px] text-ink-faint">Essas respostas preenchem seu CRM e organizam seu funil de vendas. O telefone é salvo sozinho.</p>
        <div className={CAIXA}>
          <div className="flex flex-col gap-2">
            {dados.map(([campo, titulo, dica]) => (
              <label key={campo} className={OPCAO}>
                <input type="checkbox" name={campo} checked={d[campo]} onChange={(e) => setD({ ...d, [campo]: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
                <span>
                  {titulo}
                  {dica && <span className="block text-[11.5px] font-normal text-ink-faint">{dica}</span>}
                </span>
              </label>
            ))}
          </div>
          <div className="flex flex-col gap-2.5">
            <p className="text-[12px] font-bold text-ink-faint">Seu cartão no CRM</p>
            <div className="rounded-[12px] border border-border bg-surface px-3.5 py-3 shadow-sm">
              <p className="text-[15px] font-bold">{d.coletar_nome ? "Maria Souza" : "Mari 🌸"}</p>
              {d.usa_empresa && <p className="text-[12.5px] italic text-ink-soft">Padaria Pão Quente</p>}
              <p className="text-[13px]">(31) 99999-0000</p>
            </div>
            {ficha.length > 0 && (
              <div className="rounded-[12px] border border-dashed border-border px-3.5 py-2.5 text-[12.5px]">
                <p className="font-bold text-ink-faint">Na ficha do cliente</p>
                {ficha.map((f) => (
                  <p key={f}>{f}</p>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-1.5 rounded-[12px] bg-surface-soft p-3">
              <p className="text-[12px] font-bold text-ink-faint">O robô pergunta aos poucos, sem parecer formulário</p>
              {dados.filter(([c]) => d[c]).map(([c, , , pergunta]) => (
                <Fala key={c} quem="Robô" minha>{pergunta}</Fala>
              ))}
              {!dados.some(([c]) => d[c]) && <Aviso>O robô não faz perguntas de cadastro.</Aviso>}
            </div>
          </div>
        </div>
      </section>

      <QuebraGeloSecao v={qg} mudar={(m) => setQg((a) => ({ ...a, ...m }))} assistente={assistente} negocio={negocio} />

      <EstiloSecoes v={est} mudar={(g, id) => setEst((a) => ({ ...a, [g]: id }))} />

      <Funil estagios={estagios} ativo={funilAtivo} setAtivo={setFunilAtivo} venda={venda} setVenda={setVenda} regras={regras} setRegras={setRegras} />

      <Resgate v={mais} mudar={mudar} />
      <Encerramento v={mais} mudar={mudar} />
      <Atendimento v={mais} mudar={mudar} />

      <section className="card px-5 py-4">
        <p className="mb-2 text-[15px] font-bold">Seu robô vai agir assim</p>
        <ul className="mb-3 flex flex-col gap-1.5 text-[13px]">
          {resumo.map((r) => (
            <li key={r}>✓ {r}</li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={salvando} className="btn btn-primary btn-md">{salvando ? "Salvando…" : "Salvar regras"}</button>
          {resultado === "ok" ? (
            <p role="status" className="text-[12.5px] font-semibold text-teal">Regras salvas.</p>
          ) : (
            resultado && <p role="status" className="text-[12.5px] font-semibold text-coral">{resultado}</p>
          )}
        </div>
      </section>
    </form>
  );
}

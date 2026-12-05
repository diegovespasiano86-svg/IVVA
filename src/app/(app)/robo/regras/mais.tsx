"use client";

import Link from "next/link";

import { textoResgate } from "@/lib/texto-resgate";

export type Mais = {
  atende_modo: "sempre" | "fora" | "dentro";
  atende_de: string;
  atende_ate: string;
  atende_dias: number[];
  atende_aviso: string;
  chama_reclama: boolean;
  chama_desconto: boolean;
  chama_naosabe: boolean;
  chama_palavras: string;
  nunca_voltar_reclamacao: boolean;
  resgate_ativo: boolean;
  resgate_escopo: "proposta" | "qualquer";
  resgate_toques: number;
  resgate_min: number;
  resgate_segundo_horas: number;
  resgate_de: number;
  resgate_ate: number;
  resgate_texto: string;
  enc_ativo: boolean;
  enc_perguntar_min: number;
  enc_aviso_horas: number;
  ocioso_ativo: boolean;
  ocioso_horas: number;
  banner_precisam: boolean;
  enc_observar_min: number;
  enc_lembrete_ativo: boolean;
  enc_lembrete_horas: number;
  silencio_de: number;
  silencio_ate: number;
  banner_espera_min: number;
};

type Props = { v: Mais; mudar: (m: Partial<Mais>) => void };

export function maisInicial(s: Record<string, unknown> | null, agenda: { de: string; ate: string; dias: number[] }): Mais {
  const v = <T,>(campo: string, padrao: T) => (s?.[campo] ?? padrao) as T;
  const modo = v<Mais["atende_modo"]>("atende_modo", "sempre");
  // Enquanto o dono não escolher outro horário, a sugestão é o da agenda.
  const proprio = modo !== "sempre";
  return {
    atende_modo: modo,
    atende_de: String(proprio ? v("atende_de", agenda.de) : agenda.de).slice(0, 5),
    atende_ate: String(proprio ? v("atende_ate", agenda.ate) : agenda.ate).slice(0, 5),
    atende_dias: proprio ? v("atende_dias", agenda.dias) : agenda.dias,
    atende_aviso: v("atende_aviso", "Recebemos sua mensagem! Respondemos assim que voltarmos."),
    chama_reclama: v("chama_reclama", true),
    chama_desconto: v("chama_desconto", true),
    chama_naosabe: v("chama_naosabe", true),
    chama_palavras: v("chama_palavras", ""),
    nunca_voltar_reclamacao: v("nunca_voltar_reclamacao", true),
    resgate_ativo: v("recuperar_conversa_ativo", true),
    resgate_escopo: v<Mais["resgate_escopo"]>("resgate_escopo", "proposta"),
    resgate_toques: v("resgate_toques", 2),
    resgate_min: v("recuperar_conversa_primeiro_toque_min", 45),
    resgate_segundo_horas: v("resgate_segundo_horas", 20),
    resgate_de: v("resgate_de", 8),
    resgate_ate: v("resgate_ate", 20),
    resgate_texto: v("resgate_texto", ""),
    enc_ativo: v("enc_ativo", true),
    enc_perguntar_min: v("enc_perguntar_min", 60),
    enc_aviso_horas: v("enc_aviso_horas", 21),
    ocioso_ativo: s?.volta_ocioso_horas != null,
    ocioso_horas: Number(s?.volta_ocioso_horas ?? 6),
    banner_precisam: v("banner_precisam", true),
    enc_observar_min: v("enc_observar_min", 15),
    enc_lembrete_ativo: v("enc_lembrete_ativo", true),
    enc_lembrete_horas: v("enc_lembrete_horas", 8),
    silencio_de: v("silencio_de", 22),
    silencio_ate: v("silencio_ate", 7),
    banner_espera_min: v("banner_espera_min", 0),
  };
}

const OPCAO = "flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5 text-[13px] font-semibold has-[:checked]:border-purple has-[:checked]:bg-purple/5";
const CAIXA = "grid gap-4 lg:grid-cols-2";
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function Escolha({ tipo = "checkbox", marcada, onChange, titulo, dica }: { tipo?: "checkbox" | "radio"; marcada: boolean; onChange: (m: boolean) => void; titulo: string; dica?: string }) {
  return (
    <label className={OPCAO}>
      <input type={tipo} checked={marcada} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-[var(--purple)]" />
      <span>
        {titulo}
        {dica && <span className="block text-[11.5px] font-normal text-ink-faint">{dica}</span>}
      </span>
    </label>
  );
}

function Numero({ rotulo, valor, min, max, onChange, depois }: { rotulo: string; valor: number; min: number; max: number; onChange: (n: number) => void; depois: string }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-[13px]">
      {rotulo}
      <input type="number" min={min} max={max} value={valor || ""} onChange={(e) => onChange(Number(e.target.value))} className="input !w-24" />
      {depois}
    </label>
  );
}

function Fala({ quem, minha, children }: { quem: string; minha?: boolean; children: React.ReactNode }) {
  return (
    <div className={`max-w-[88%] rounded-[10px] border border-border px-3 py-1.5 text-[13px] ${minha ? "self-end bg-purple/10" : "self-start bg-surface"}`}>
      <span className="block text-[11px] font-bold text-ink-faint">{quem}</span>
      {children}
    </div>
  );
}

const Aviso = ({ children }: { children: React.ReactNode }) => <p className="self-center text-center text-[11.5px] text-ink-faint">{children}</p>;
const Exemplo = ({ children }: { children: React.ReactNode }) => <div className="flex flex-col gap-1.5 self-start rounded-[12px] bg-surface-soft p-3">{children}</div>;

function Secao({ titulo, sobre, children }: { titulo: string; sobre: string; children: React.ReactNode }) {
  return (
    <section className="card px-5 py-4">
      <p className="text-[15px] font-bold">{titulo}</p>
      <p className="mb-3 text-[12.5px] text-ink-faint">{sobre}</p>
      <div className={CAIXA}>{children}</div>
    </section>
  );
}

export function Horario({ v, mudar, horarioNegocio = null, linkHorario = "/calendario" }: Props & { horarioNegocio?: string | null; linkHorario?: string }) {
  const roboDeNoite = v.atende_modo !== "dentro";
  return (
    <Secao titulo="1. Quando o robô atende?" sobre="Fora do horário dele, a conversa fica esperando você na Caixa de atendimento.">
      <div className="flex flex-col gap-2">
        {(
          [
            ["sempre", "Sempre, 24 horas", ""],
            ["fora", "Só fora do meu horário", horarioNegocio ? "No seu horário quem responde é você." : "No horário abaixo quem responde é você."],
            ["dentro", horarioNegocio ? "Só no meu horário" : "Só no horário abaixo", "Fora dele o robô não responde."],
          ] as const
        ).map(([m, t, d]) => (
          <Escolha key={m} tipo="radio" titulo={t} dica={d} marcada={v.atende_modo === m} onChange={() => mudar({ atende_modo: m })} />
        ))}
        {v.atende_modo !== "sempre" && horarioNegocio && (
          <p className="text-[12.5px] text-ink-soft">
            Seu horário: <b className="text-ink">{horarioNegocio}</b> · vem de Endereço e horário.{" "}
            <Link href={linkHorario} className="font-bold text-purple">
              editar
            </Link>
          </p>
        )}
        {v.atende_modo !== "sempre" && (
          <>
            {!horarioNegocio && (
            <>
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              das <input type="time" aria-label="Início" value={v.atende_de} onChange={(e) => mudar({ atende_de: e.target.value })} className="input !w-32" />
              às <input type="time" aria-label="Fim" value={v.atende_ate} onChange={(e) => mudar({ atende_ate: e.target.value })} className="input !w-32" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DIAS.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={v.atende_dias.includes(i)}
                  onClick={() => mudar({ atende_dias: v.atende_dias.includes(i) ? v.atende_dias.filter((x) => x !== i) : [...v.atende_dias, i].sort() })}
                  className={`rounded-full border px-3 py-1 text-[12px] font-bold ${v.atende_dias.includes(i) ? "border-purple bg-purple/10 text-purple" : "border-border text-ink-faint"}`}
                >
                  {d}
                </button>
              ))}
            </div>
            </>
            )}
            <label className="text-[12.5px] font-semibold">
              Aviso quando o robô não estiver atendendo (deixe vazio para não avisar)
              <textarea rows={2} maxLength={500} value={v.atende_aviso} onChange={(e) => mudar({ atende_aviso: e.target.value })} className="input mt-1 !h-auto w-full py-2" />
            </label>
          </>
        )}
      </div>
      <Exemplo>
        <Aviso>Cliente escreve às 21:00 de um dia marcado</Aviso>
        <Fala quem="Cliente">Oi, vocês têm horário amanhã?</Fala>
        {v.atende_modo === "sempre" || (roboDeNoite && !(v.atende_de <= "21:00" && v.atende_ate > "21:00")) || (!roboDeNoite && v.atende_de <= "21:00" && v.atende_ate > "21:00") ? (
          <Fala quem="Robô" minha>Oi! Temos sim. Prefere manhã ou tarde?</Fala>
        ) : v.atende_aviso.trim() ? (
          <Fala quem="Aviso automático" minha>{v.atende_aviso}</Fala>
        ) : (
          <Aviso>A mensagem fica esperando você responder.</Aviso>
        )}
      </Exemplo>
    </Secao>
  );
}

export function Chama({ v, mudar }: Props) {
  const [pergunta, resposta] = v.chama_desconto
    ? ["Consegue um desconto?", "Vou chamar uma pessoa da equipe para ver isso com você."]
    : v.chama_reclama
      ? ["Não gostei do atendimento.", "Sinto muito. Já chamei uma pessoa da equipe."]
      : ["Quero falar com uma pessoa.", "Claro, já chamei uma pessoa da equipe."];
  return (
    <Secao titulo="2. Quando ele chama você?" sobre="Quando o cliente pede uma pessoa, ele sempre chama.">
      <div className="flex flex-col gap-2">
        <Escolha titulo="Cliente reclama" marcada={v.chama_reclama} onChange={(m) => mudar({ chama_reclama: m })} dica="Desmarcado: só reclamações graves." />
        <Escolha titulo="Cliente pede desconto" marcada={v.chama_desconto} onChange={(m) => mudar({ chama_desconto: m })} />
        <Escolha titulo="Robô não sabe responder" marcada={v.chama_naosabe} onChange={(m) => mudar({ chama_naosabe: m })} />
        <label className="text-[12.5px] font-semibold">
          Palavras que também chamam você (opcional)
          <input maxLength={300} value={v.chama_palavras} onChange={(e) => mudar({ chama_palavras: e.target.value })} placeholder="orçamento especial, atacado" className="input mt-1 w-full" />
        </label>
      </div>
      <Exemplo>
        <Fala quem="Cliente">{pergunta}</Fala>
        <Fala quem="Robô" minha>{resposta}</Fala>
        <Aviso>🔔 Você recebe o alerta na Caixa de atendimento</Aviso>
      </Exemplo>
    </Secao>
  );
}

export function Resgate({ v, mudar }: Props) {
  const proposta = v.resgate_escopo === "proposta" ? "o horário de sexta às 15h" : null;
  const emHoras = v.resgate_min >= 60 && v.resgate_min % 60 === 0;
  return (
    <Secao titulo="6. Cliente sumiu sem finalizar" sobre="O robô retoma a conversa sozinho, sempre dentro das 24 horas do WhatsApp (sem modelo pago; conta nas 1.000 mensagens grátis da Meta por mês).">
      <div className="flex flex-col gap-2">
        <Escolha titulo="Enviar mensagem de resgate" marcada={v.resgate_ativo} onChange={(m) => mudar({ resgate_ativo: m })} />
        {v.resgate_ativo && (
          <>
            <Escolha tipo="radio" titulo="Só quando ficou um horário ou proposta sem resposta (recomendado)" marcada={v.resgate_escopo === "proposta"} onChange={() => mudar({ resgate_escopo: "proposta" })} />
            <Escolha tipo="radio" titulo="Qualquer conversa em que o cliente parou de responder" marcada={v.resgate_escopo === "qualquer"} onChange={() => mudar({ resgate_escopo: "qualquer" })} dica="Pode alcançar quem só deixou de se despedir." />
            <Numero rotulo="1ª mensagem depois de" valor={v.resgate_min} min={5} max={1200} onChange={(n) => mudar({ resgate_min: n })} depois={emHoras ? `minutos (${v.resgate_min / 60} h)` : "minutos"} />
            <Escolha titulo="Enviar uma 2ª mensagem" marcada={v.resgate_toques === 2} onChange={(m) => mudar({ resgate_toques: m ? 2 : 1 })} />
            {v.resgate_toques === 2 && <Numero rotulo="2ª depois de" valor={v.resgate_segundo_horas} min={2} max={23} onChange={(n) => mudar({ resgate_segundo_horas: n })} depois="horas da última mensagem do cliente" />}
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              Enviar só das
              <input type="number" aria-label="Hora inicial" min={0} max={23} value={v.resgate_de} onChange={(e) => mudar({ resgate_de: Number(e.target.value) })} className="input !w-20" />h às
              <input type="number" aria-label="Hora final" min={1} max={24} value={v.resgate_ate} onChange={(e) => mudar({ resgate_ate: Number(e.target.value) })} className="input !w-20" />h
            </div>
            <label className="text-[12.5px] font-semibold">
              Seu texto da 1ª mensagem (opcional, use {"{nome}"})
              <input maxLength={500} value={v.resgate_texto} onChange={(e) => mudar({ resgate_texto: e.target.value })} placeholder="Oi, {nome}! Posso ajudar a concluir?" className="input mt-1 w-full" />
            </label>
          </>
        )}
      </div>
      <Exemplo>
        {v.resgate_ativo ? (
          <>
            <Fala quem="Robô" minha>{proposta ? "Tenho sexta às 15h. Posso reservar?" : "Quer saber mais algum detalhe?"}</Fala>
            <Aviso>Cliente não responde por {v.resgate_min} minutos</Aviso>
            <Fala quem="Robô" minha>{textoResgate(1, "Maria", proposta, v.resgate_texto)}</Fala>
            {v.resgate_toques === 2 && (
              <>
                <Aviso>Ainda sem resposta, {v.resgate_segundo_horas} horas depois</Aviso>
                <Fala quem="Robô" minha>{textoResgate(2, "Maria", proposta, null)}</Fala>
              </>
            )}
          </>
        ) : (
          <Aviso>O robô não manda mensagem para quem sumiu.</Aviso>
        )}
      </Exemplo>
    </Secao>
  );
}

export function Encerramento({ v, mudar }: Props) {
  return (
    <Secao titulo="7. Encerrar conversas que você atendeu" sobre="Depois que você atende, o robô pode fechar o assunto por você.">
      <div className="flex flex-col gap-2">
        <Escolha titulo="O robô pergunta se pode encerrar, lembra e avisa antes de encerrar" marcada={v.enc_ativo} onChange={(m) => mudar({ enc_ativo: m })} />
        {v.enc_ativo && (
          <>
            <Numero rotulo="Assunto resolvido: perguntar depois de" valor={v.enc_perguntar_min} min={15} max={1200} onChange={(n) => mudar({ enc_perguntar_min: n })} depois="minutos" />
            <Numero rotulo="Depois da sua última mensagem, o robô lê a conversa em" valor={v.enc_observar_min} min={5} max={240} onChange={(n) => mudar({ enc_observar_min: n })} depois="minutos" />
            <Escolha titulo="Mandar um lembrete gentil quando o cliente não respondeu" marcada={v.enc_lembrete_ativo} onChange={(m) => mudar({ enc_lembrete_ativo: m })} />
            {v.enc_lembrete_ativo && <Numero rotulo="Lembrar depois de" valor={v.enc_lembrete_horas} min={2} max={22} onChange={(n) => mudar({ enc_lembrete_horas: n })} depois="horas da sua última mensagem" />}
            <Numero rotulo="Sem resposta: avisar e encerrar após" valor={v.enc_aviso_horas} min={12} max={23} onChange={(n) => mudar({ enc_aviso_horas: n })} depois="horas da última mensagem do cliente" />
          </>
        )}
      </div>
      <Exemplo>
        {v.enc_ativo ? (
          <>
            <Fala quem="Você" minha>Prontinho, ficou resolvido!</Fala>
            <Aviso>{v.enc_perguntar_min} minutos depois</Aviso>
            <Fala quem="Robô" minha>Tem algo mais em que eu possa ajudar? Posso encerrar nossa conversa?</Fala>
          </>
        ) : (
          <Aviso>Nenhuma mensagem é enviada. A conversa fecha sozinha depois de 24 horas.</Aviso>
        )}
      </Exemplo>
    </Secao>
  );
}

export function Atendimento({ v, mudar }: Props) {
  return (
    <Secao titulo="8. Conversas que você atende e o aviso “Precisam de você”" sobre="Vale também para quando você responde direto pelo WhatsApp do celular.">
      <div className="flex flex-col gap-2">
        <div className="rounded-[10px] border border-border px-3.5 py-2.5 text-[12.5px] leading-relaxed">
          <p><b>Precisam de você:</b> o cliente mandou a última mensagem (ou o robô pediu ajuda) e ninguém respondeu ainda. Só essas contam no aviso vermelho.</p>
          <p className="mt-1"><b>Aguardando cliente:</b> você ou a equipe já respondeu e a conversa espera o cliente. Não gera alarme. Se o cliente responder, volta para “Precisam de você”.</p>
        </div>
        <Escolha titulo="Mostrar o aviso vermelho no topo quando houver clientes esperando resposta" marcada={v.banner_precisam} onChange={(m) => mudar({ banner_precisam: m })} />
        {v.banner_precisam && <Numero rotulo="Avisar só quando o cliente esperar há mais de" valor={v.banner_espera_min} min={0} max={1440} onChange={(n) => mudar({ banner_espera_min: n })} depois="minutos (0 = avisar na hora)" />}
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-border px-3 py-2.5 text-[13px] font-semibold">
          Horário de silêncio do robô (não manda lembrete nem pergunta): das
          <input type="number" min={0} max={23} value={v.silencio_de} onChange={(e) => mudar({ silencio_de: Number(e.target.value) })} aria-label="Início do silêncio" className="input !w-20" />h às
          <input type="number" min={0} max={23} value={v.silencio_ate} onChange={(e) => mudar({ silencio_ate: Number(e.target.value) })} aria-label="Fim do silêncio" className="input !w-20" />h
          <span className="text-[11.5px] font-normal text-ink-faint">(mesmo número nos dois = sem silêncio)</span>
        </div>
        <Escolha
          titulo="Devolver ao robô sozinho as conversas que respondi e o cliente não voltou"
          dica="Só vale quando a última mensagem foi sua. Reclamações, clientes com estrela e conversas silenciadas ficam com você."
          marcada={v.ocioso_ativo}
          onChange={(m) => mudar({ ocioso_ativo: m })}
        />
        {v.ocioso_ativo && <Numero rotulo="Devolver depois de" valor={v.ocioso_horas} min={1} max={168} onChange={(n) => mudar({ ocioso_horas: n })} depois="horas sem nenhuma mensagem" />}
      </div>
      <Exemplo>
        {v.ocioso_ativo ? (
          <>
            <Fala quem="Você" minha>Te envio o orçamento ainda hoje!</Fala>
            <Aviso>{v.ocioso_horas} h sem ninguém escrever</Aviso>
            <Aviso>A conversa volta para o robô, que responde quando o cliente escrever.</Aviso>
          </>
        ) : (
          <Aviso>A conversa fica com você até você passar para o robô (ou até encerrar sozinha, pelo item 7).</Aviso>
        )}
      </Exemplo>
    </Secao>
  );
}

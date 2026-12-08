import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Chat, { type Mensagem } from "../chat";
import type { Anexo } from "@/lib/anexos";
import { fraseRetorno } from "@/lib/regra-retorno";
import { estadoRobo } from "@/lib/robo-atendimento";
import { janelaAberta } from "@/lib/janela-whatsapp";
import { encerrarConversa } from "../../actions";
import EtiquetasListas from "@/components/etiquetas-listas";
import MarcadoresDoCliente from "@/components/marcadores";
import { carregarMarcadores } from "@/lib/marcadores";
import { atribuirConversa } from "../../../clientes/segmentacao-actions";
import AtendimentoRobo from "../../../clientes/atendimento-robo";
import { CATEGORIA_LABEL, SENTIMENTO_LABEL, type CategoriaResumo, type Sentimento } from "@/lib/resumo-conversas";

const STATUS_LABEL: Record<string, string> = {
  bot: "Com o robô",
  humano: "Com atendente",
  encerrada: "Encerrada",
};

const FUSO = "America/Sao_Paulo";
const dataBr = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });

export default async function ConversaDetalhePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: conversa } = await supabase
    .from("conversations")
    .select("id, tenant_id, status, created_at, handoff_motivo, assigned_user_id, contact_id, contacts(nome, telefone, robo_modo, robo_silenciado_ate, favorito)")
    .eq("id", id)
    .maybeSingle();

  if (!conversa) notFound();

  const { data: equipe } = await supabase.from("users").select("id, nome").order("nome");

  // As 1.000 mais recentes (depois voltam para a ordem de leitura).
  const { data: recentes } = await supabase
    .from("messages")
    .select("id, remetente, conteudo, created_at, fontes, anexo")
    .eq("conversation_id", id)
    .order("created_at", { ascending: false })
    .limit(1000);

  const { data: resumo } = await supabase
    .from("conversation_summaries")
    .select("resumo, categoria, desfecho, perguntas_principais, sentimento, interesse, motivo_perda")
    .eq("conversation_id", id)
    .maybeSingle();

  const { data: rascunho } = await supabase
    .from("conversation_rascunhos")
    .select("id, conteudo, fontes")
    .eq("conversation_id", id)
    .eq("status", "pendente")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const contato = conversa.contacts as unknown as {
    nome: string;
    telefone: string;
    robo_modo: string | null;
    robo_silenciado_ate: string | null;
    favorito: boolean | null;
  } | null;

  const { data: regra } = await supabase.rpc("robo_regra_retorno_ver");
  const agora = new Date();
  const hoje = dataBr(agora);
  const ontem = dataBr(new Date(agora.getTime() - 86400000));

  const mensagens: Mensagem[] = (recentes ?? []).reverse().map((m) => {
    const d = new Date(m.created_at);
    const data = dataBr(d);
    return {
      id: m.id,
      de: m.remetente as Mensagem["de"],
      texto: m.conteudo,
      hora: d.toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }),
      dia: data === hoje ? "Hoje" : data === ontem ? "Ontem" : data,
      fontes: Array.isArray(m.fontes) ? (m.fontes as string[]) : [],
      anexo: m.anexo ? (({ tipo, nome, tamanho }) => ({ tipo, nome, tamanho }))(m.anexo as Anexo) : null,
    };
  });

  // Vale a última mensagem do cliente em qualquer conversa dele, inclusive nas encerradas.
  const janelaFechada = !(await janelaAberta(supabase, conversa.contact_id));
  const { data: contaWa } = janelaFechada
    ? await supabase.from("whatsapp_accounts").select("display_phone_number").maybeSingle()
    : { data: null };
  const numeroNegocio = String(contaWa?.display_phone_number ?? "").replace(/\D/g, "");

  const nome = contato?.nome ?? "Contato";
  const marcadores = await carregarMarcadores(supabase, conversa.contact_id);
  const marcas = marcadores.de(conversa.contact_id);
  // A chave refaz o quadro quando a marca muda em outro lugar da tela.
  const quadroMarcas = (
    <EtiquetasListas
      key={[...marcas.etiquetaIds, ...marcas.listaIds].join()}
      semCartao
      contactId={conversa.contact_id}
      etiquetas={marcadores.etiquetas}
      listas={marcadores.listas}
      etiquetasAtivas={marcas.etiquetaIds}
      listasAtivas={marcas.listaIds}
    />
  );
  const status = conversa.status as "bot" | "humano" | "encerrada";
  const responsavel = (equipe ?? []).find((u) => u.id === conversa.assigned_user_id)?.nome as string | undefined;
  const subtitulo = [STATUS_LABEL[status] ?? status, responsavel, contato?.telefone].filter(Boolean).join(" · ");

  const painel = (
    <>
      <div className="wa-bloco flex flex-col items-center text-center">
        <span className="wa-avatar mb-3 h-28 w-28 text-[34px]" aria-hidden="true">{nome.slice(0, 2).toUpperCase()}</span>
        <p className="text-[22px]">{nome}</p>
        {contato?.telefone && <p className="text-[15px] text-[var(--wa-fraco)]">{contato.telefone}</p>}
        <p className="mt-2"><span className="wa-etiqueta" data-tom={status === "humano" ? "perigo" : undefined}>{STATUS_LABEL[status] ?? status}</span></p>
        <Link href={`/clientes/${conversa.contact_id}`} className="mt-3 text-[14px] font-semibold text-[var(--wa-acao)]">
          Abrir ficha do cliente
        </Link>
      </div>

      <div className="wa-bloco">{quadroMarcas}</div>

      {conversa.handoff_motivo && (
        <div className="wa-bloco">
          <p className="wa-rotulo !text-coral">Motivo do encaminhamento</p>
          <p className="text-[14px]">{conversa.handoff_motivo}</p>
        </div>
      )}

      {status !== "encerrada" && contato && (
        <div className="wa-bloco">
          <p className="wa-rotulo">Atendimento do robô</p>
          <AtendimentoRobo contactId={conversa.contact_id} modo={contato.robo_modo} silenciadoAte={contato.robo_silenciado_ate} />
        </div>
      )}

      {status !== "encerrada" && (equipe ?? []).length > 0 && (
        <form action={atribuirConversa} className="wa-bloco flex flex-wrap items-center gap-2">
          <input type="hidden" name="conversation_id" value={conversa.id} />
          <label htmlFor="resp" className="wa-rotulo !mb-0 w-full">Responsável</label>
          <select key={conversa.assigned_user_id ?? "fila"} id="resp" name="user_id" defaultValue={conversa.assigned_user_id ?? ""} className="select !h-9 min-w-0 flex-1">
            <option value="">Ninguém (fila geral)</option>
            {(equipe ?? []).map((u) => (
              <option key={u.id} value={u.id}>{u.nome}</option>
            ))}
          </select>
          <button type="submit" className="btn btn-secondary btn-sm" title="Define quem da equipe cuida desta conversa">Atribuir</button>
        </form>
      )}

      {resumo && (
        <div className="wa-bloco">
          <p className="wa-rotulo">Resumo da conversa</p>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="wa-etiqueta">{CATEGORIA_LABEL[resumo.categoria as CategoriaResumo] ?? resumo.categoria}</span>
            <span className="wa-etiqueta" data-tom={resumo.desfecho === "fechou" ? undefined : "perigo"}>{resumo.desfecho === "fechou" ? "Fechou" : "Não fechou"}</span>
            {resumo.interesse ? (
              <span className="wa-etiqueta" title={`Interesse ${resumo.interesse} de 5`}>{"🔥".repeat(resumo.interesse)}</span>
            ) : null}
            {resumo.sentimento ? <span className="wa-etiqueta">{SENTIMENTO_LABEL[resumo.sentimento as Sentimento] ?? resumo.sentimento}</span> : null}
          </div>
          <p className="text-[14px]">{resumo.resumo}</p>
          {Array.isArray(resumo.perguntas_principais) && resumo.perguntas_principais.length > 0 && (
            <ul className="mt-2 flex flex-col gap-0.5">
              {(resumo.perguntas_principais as string[]).map((p, i) => (
                <li key={i} className="text-[13px] text-[var(--wa-fraco)]">• {p}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {status !== "encerrada" && (
        <form action={encerrarConversa} className="px-6 py-4">
          <input type="hidden" name="conversation_id" value={conversa.id} />
          <button type="submit" className="text-[14.5px] font-semibold text-coral" title="Encerra e tira da fila de atendimento">Encerrar conversa</button>
        </form>
      )}
    </>
  );

  return (
    <Chat
      key={conversa.id}
      id={conversa.id}
      nome={nome}
      subtitulo={subtitulo}
      status={status}
      mensagens={mensagens}
      rascunho={rascunho ? { id: rascunho.id, texto: rascunho.conteudo, fontes: Array.isArray(rascunho.fontes) ? (rascunho.fontes as string[]) : [] } : null}
      janelaFechada={janelaFechada}
      linkConvite={numeroNegocio ? `https://wa.me/${numeroNegocio}` : null}
      negocioId={conversa.tenant_id}
      regraRetorno={fraseRetorno(regra?.modo, regra?.minutos ?? 30)}
      soHumano={Boolean(contato?.favorito) || estadoRobo(contato?.robo_modo, contato?.robo_silenciado_ate).tipo !== "atende"}
      painel={painel}
      marcadores={<MarcadoresDoCliente catalogo={marcadores} marcas={marcas} />}
      quadroMarcas={quadroMarcas}
    />
  );
}

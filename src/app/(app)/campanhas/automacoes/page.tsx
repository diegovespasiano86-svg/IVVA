import Guia from "@/components/guia";
import Janela, { Conversa } from "@/components/janela";
import KpiCard from "@/components/kpi-card";
import { salvarTextoAutomacao } from "./actions";
import Link from "next/link";
import { ArrowLeft, Bell, Cake, Clock, HeartHandshake, MessageCircleHeart, Mic, RefreshCw, Star, Users, Zap, type LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/page-header";
import SubAbas, { ABAS_AUTOMACOES } from "@/components/sub-abas";
import EmptyState from "@/components/empty-state";
import { temRecurso, planoMinimoPara, nomePlano, type Recurso } from "@/lib/planos";
import { pode } from "@/lib/permissoes";

type Cfg = {
  pos_venda_ativo?: boolean;
  reengajamento_ativo?: boolean;
  reengajamento_dias_inatividade?: number | null;
  aniversario_ativo?: boolean;
  lista_espera_ativo?: boolean;
  recuperar_conversa_ativo?: boolean;
  indicacao_recompensa_ativo?: boolean;
  responder_audio_ativo?: boolean;
  link_avaliacao_google?: string | null;
};

type Campo = "pos_venda_mensagem" | "aniversario_mensagem" | "indicacao_recompensa_texto";
type Automacao = { titulo: string; texto: string; icon: LucideIcon; ativa: boolean; detalhe?: string; fixa?: boolean; recurso?: Recurso; exemplo: string; campo?: Campo; entrega: string };

const COMO_CHEGA = (negocio: string) => ({
  lembrete: "Oi, Marcos! Passando para lembrar do seu horário amanhã. Posso confirmar?",
  posVenda: "Oi, Marcos! Como foi? Sua opinião ajuda muito a gente.",
  sumiu: `Oi, Marcos! Faz um tempinho que não nos falamos. Posso te ajudar com alguma coisa? Aqui é da ${negocio}.`,
  aniversario: "Parabéns, Marcos! Preparamos um mimo para você este mês.",
  espera: "Oi, Marcos! Abriu uma vaga. Quer ficar com ela?",
  retomar: "Oi, Marcos! Ficou alguma dúvida? Posso separar para você.",
  avaliacao: "Oi, Marcos! Se gostou, avalia a gente no Google? Leva um minuto.",
  indicacao: "Oi, Marcos! Indique um amigo e vocês dois ganham um benefício.",
  audio: "Quando o cliente envia um áudio, o robô responde em áudio com a voz escolhida.",
});

export default async function AutomacoesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes, tenants(plano, nome)").eq("id", user?.id ?? "").maybeSingle();
  const loja = perfil?.tenants as unknown as { plano: string; nome: string } | null;
  const plano = loja?.plano;
  const ex = COMO_CHEGA(loja?.nome ?? "sua loja");
  const podeEditar = pode(perfil, "robo", "editar");

  if (!pode(perfil, "robo", "ver")) {
    return (
      <div>
        <PageHeader icon={Zap} title="Automações" />
        <div className="card">
          <EmptyState icon={Zap} title="Só o dono do negócio vê as automações" />
        </div>
      </div>
    );
  }

  const { data } = await supabase.from("bot_settings").select("*").maybeSingle();
  const c = (data ?? {}) as Cfg & Partial<Record<Campo, string | null>>;
  const { count: tarefas } = await supabase.from("outreach_tasks").select("id", { count: "exact", head: true }).eq("status", "pendente");

  const lista: Automacao[] = [
    { titulo: "Lembrete de horário", texto: "Avisa o cliente antes do atendimento e pede confirmação com um toque.", icon: Bell, ativa: true, fixa: true, detalhe: "Sempre ligado", exemplo: ex.lembrete, entrega: "Mensagem automática antes do horário." },
    { titulo: "Pós-venda", texto: "Pergunta como foi o atendimento depois que ele termina.", icon: HeartHandshake, ativa: !!c.pos_venda_ativo, exemplo: c.pos_venda_mensagem || ex.posVenda, campo: "pos_venda_mensagem", entrega: "Mensagem automática depois do atendimento." },
    {
      titulo: "Sentimos sua falta",
      texto: "Cria tarefas para a equipe chamar clientes que sumiram. É aqui que se liga o resgate de quem sumiu; as tarefas aparecem em Oportunidades.",
      icon: Users,
      ativa: !!c.reengajamento_ativo,
      recurso: "reengajamento_automatico",
      exemplo: ex.sumiu,
      entrega: "Cria uma tarefa: quem envia a mensagem é a equipe.",
      detalhe: c.reengajamento_ativo && c.reengajamento_dias_inatividade ? `Após ${c.reengajamento_dias_inatividade} dias sem voltar` : undefined,
    },
    { titulo: "Aniversário", texto: "Lembra a equipe de parabenizar quem faz aniversário.", icon: Cake, ativa: !!c.aniversario_ativo, exemplo: c.aniversario_mensagem || ex.aniversario, campo: "aniversario_mensagem", entrega: "Lembrete para a equipe, com o texto pronto." },
    { titulo: "Lista de espera", texto: "Avisa o próximo da fila quando surge uma vaga.", icon: Clock, ativa: !!c.lista_espera_ativo, recurso: "fila_espera", exemplo: ex.espera, entrega: "Avisa o próximo da fila quando abre vaga." },
    { titulo: "Recuperar conversa esfriada", texto: "Retoma a conversa de quem pediu horário e não confirmou.", icon: RefreshCw, ativa: !!c.recuperar_conversa_ativo, exemplo: ex.retomar, entrega: "Retomada dentro da janela de 24 horas." },
    { titulo: "Pedido de avaliação no Google", texto: "Convida clientes satisfeitos a avaliar o negócio.", icon: Star, ativa: !!c.link_avaliacao_google, detalhe: c.link_avaliacao_google ? "Link configurado" : "Falta informar o link", exemplo: ex.avaliacao, entrega: "Convite para avaliar, com o seu link." },
    { titulo: "Indicação com recompensa", texto: "Estimula clientes a indicarem amigos.", icon: MessageCircleHeart, ativa: !!c.indicacao_recompensa_ativo, exemplo: c.indicacao_recompensa_texto || ex.indicacao, campo: "indicacao_recompensa_texto", entrega: "O robô conta a recompensa ao cliente." },
    { titulo: "Resposta por áudio", texto: "O robô responde em áudio quando o cliente manda áudio.", icon: Mic, ativa: !!c.responder_audio_ativo, recurso: "resposta_por_audio", exemplo: ex.audio, entrega: "Vale quando o cliente manda áudio." },
  ];

  return (
    <div>
      <Link href="/campanhas" className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-soft hover:text-ink">
        <ArrowLeft size={15} /> Campanhas
      </Link>
      <PageHeader
        icon={Zap}
        title="Automações"
        subtitle="Tudo o que a ivva faz sozinha, num lugar só: modelos prontos, o liga e desliga e as sequências."
        actions={
          <Link href="/robo/automacoes" className="btn btn-primary btn-md">
            Ligar e ajustar
          </Link>
        }
      />
      <SubAbas rotulo="Áreas das automações" abas={ABAS_AUTOMACOES} ativa="/campanhas/automacoes" />
      <Guia
        id="automacoes"
        titulo={"Automação ou campanha?"}
        texto={"Campanha é um envio que você decide agora. Automação repete sozinha quando algo acontece."}
        passos={[{ titulo: "Algo acontece", texto: "Ex.: o atendimento terminou ou o cliente sumiu." }, { titulo: "A ivva espera", texto: "O tempo que você configurar." }, { titulo: "A ivva age", texto: "Manda a mensagem ou cria a tarefa." }]}
        atalhos={[{ href: "/campanhas", label: "Ver disparos" }]}
      />
      <div className="mb-4 grid gap-3.5 sm:grid-cols-3">
        <KpiCard label="Ligadas" numero={lista.filter((a) => a.ativa && !(a.recurso && !temRecurso(plano, a.recurso))).length} hint={`de ${lista.length} modelos`} href="/robo/automacoes" acao="Ligar e ajustar" />
        <KpiCard label="Clientes para chamar" numero={tarefas ?? 0} hint="Oportunidades pendentes" href="/tarefas" acao="Ver oportunidades" />
        <KpiCard label="Sequências" value="Acompanhar" hint="Quem ainda não respondeu" href="/campanhas/cadencias" acao="Abrir" />
      </div>
      <section className="card mb-5 px-5 py-4" aria-label="Linha do tempo das automações">
        <p className="text-[14px] font-bold">O que a ivva faz sozinha com um cliente</p>
        <p className="mb-3 text-[12px] text-ink-faint">Do primeiro contato até voltar a comprar. Verde = ligada; cinza = desligada.</p>
        <ol className="grid gap-2 md:grid-cols-5">
          {[
            { quando: "Na conversa", itens: ["Resposta por áudio", "Recuperar conversa esfriada"] },
            { quando: "Antes do horário", itens: ["Lembrete de horário"] },
            { quando: "Depois do atendimento", itens: ["Pós-venda", "Pedido de avaliação no Google"] },
            { quando: c.reengajamento_dias_inatividade ? `Após ${c.reengajamento_dias_inatividade} dias sem voltar` : "Quando some", itens: ["Sentimos sua falta", "Lista de espera"] },
            { quando: "No aniversário", itens: ["Aniversário", "Indicação com recompensa"] },
          ].map((f, i) => (
            <li key={f.quando} className="rounded-[12px] border border-border bg-surface-soft px-3 py-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-faint">{i + 1} · {f.quando}</p>
              <ul className="mt-1.5 flex flex-col gap-1">
                {f.itens.map((t) => {
                  const a = lista.find((x) => x.titulo === t);
                  const on = !!a && a.ativa && !(a.recurso && !temRecurso(plano, a.recurso));
                  return (
                    <li key={t} className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${on ? "bg-teal" : "bg-ink-faint/50"}`} aria-hidden />
                      <span className={on ? "text-ink" : "text-ink-soft"}>{t}</span>
                      <span className="sr-only">{on ? " (ligada)" : " (desligada)"}</span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      </section>
      <h2 className="mb-2 text-[15px] font-extrabold">Modelos prontos do ivva</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((a) => {
          const Icon = a.icon;
          const bloqueada = !!a.recurso && !temRecurso(plano, a.recurso);
          const ativa = a.ativa && !bloqueada;
          return (
            <section key={a.titulo} className={`card card-lift flex flex-col px-5 py-5 ${bloqueada ? "opacity-70" : ""}`}>
              <div className="mb-3 flex items-start justify-between gap-2">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${ativa ? "bg-[#e3f4ef] text-teal" : "bg-surface-soft text-ink-faint"}`}>
                  <Icon size={19} />
                </span>
                <span className={`badge ${ativa ? "badge-success" : "badge-neutral"}`}>{bloqueada ? `A partir do ${nomePlano(planoMinimoPara(a.recurso!))}` : a.fixa ? "Sempre ligada" : ativa ? "Ligada" : "Desligada"}</span>
              </div>
              <h2 className="text-[14.5px] font-extrabold">{a.titulo}</h2>
              <p className="mt-1 flex-1 text-[12.5px] leading-snug text-ink-soft">{a.texto}</p>
              {!bloqueada && a.detalhe && <p className="mt-2 text-[11.5px] font-semibold text-purple">{a.detalhe}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <Janela botao="👁 Ver como chega" titulo={`Como chega: ${a.titulo}`}>
                  <p className="mb-2 text-[12.5px] text-ink-soft">{a.entrega}</p>
                  <Conversa falas={[{ quem: loja?.nome ?? "Sua loja", texto: a.exemplo.replaceAll("{nome}", "Marcos"), nossa: true }, { quem: "Marcos (exemplo)", texto: "Oi! Tenho interesse 👍" }]} />
                  <p className="mt-2 text-[12px] text-ink-faint">Exemplo. Fora da janela de 24 horas, a Meta cobra pelo modelo de mensagem.</p>
                </Janela>
                {a.campo && podeEditar && !bloqueada && (
                  <Janela botao="✏️ Mensagem" titulo={`Mensagem: ${a.titulo}`}>
                    <form action={salvarTextoAutomacao}>
                      <input type="hidden" name="campo" value={a.campo} />
                      <textarea name="texto" defaultValue={c[a.campo] ?? ""} placeholder={a.exemplo} maxLength={600} className="input min-h-[110px] w-full" aria-label="Texto da mensagem" />
                      <p className="mt-1 text-[12px] text-ink-faint">Em branco, vale o texto padrão.</p>
                      <button className="btn btn-primary btn-md mt-3">Salvar mensagem</button>
                    </form>
                  </Janela>
                )}
                {!a.fixa && <Link href={bloqueada ? "/assinatura" : "/robo/automacoes"} className="btn btn-ghost btn-sm">{bloqueada ? "Ver planos" : "⚙ Ligar e ajustar"}</Link>}
              </div>
            </section>
          );
        })}
        <Link href="/campanhas/cadencias" className="card card-lift flex min-h-[170px] flex-col items-center justify-center border-dashed px-5 py-5 text-center">
          <span className="text-[26px] text-purple">＋</span>
          <b className="text-[14px]">Criar a minha sequência</b>
          <span className="mt-1 text-[12.5px] text-ink-soft">Escolha os dias e os textos. A ivva cria as tarefas.</span>
        </Link>
      </div>
      <p className="mt-5 text-[12.5px] text-ink-soft">
        Para ligar, desligar ou ajustar cada uma, use a aba{" "}
        <Link href="/robo/automacoes" className="font-bold text-purple hover:underline">
          Ligar e ajustar
        </Link>
        . O resgate de conversas esfriadas tem detalhes (horário, número de mensagens) em{" "}
        <Link href="/robo/regras" className="font-bold text-purple hover:underline">
          Meu robô &gt; Regras do robô
        </Link>
        .
      </p>
    </div>
  );
}

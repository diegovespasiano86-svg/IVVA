import Link from "next/link";
import { CalendarDays, ClipboardList, ListChecks, MessageSquare } from "lucide-react";
import AtendimentoAgora from "@/components/atendimento-agora";
import KpiCard from "@/components/kpi-card";
import { createClient } from "@/lib/supabase/server";
import { resumoTarefasCrm } from "@/lib/crm-tarefas";
import { obterEscopo } from "@/lib/escopo-profissional";
import { termosDoNegocio } from "@/lib/termos";
import Palco from "@/components/palco";
import AbrirIvva from "@/components/abrir-ivva";

export const dynamic = "force-dynamic";

const FUSO = "America/Sao_Paulo";
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });

/** ivva Hoje: o painel de começo do dia. Só mostra dado real do negócio. */
export default async function IvvaHojePage() {
  const supabase = await createClient();
  const escopo = await obterEscopo(supabase);
  const veEquipe = escopo?.role === "dono" || Boolean(escopo?.veEquipe);
  const meuId = escopo?.professionalId ?? "00000000-0000-0000-0000-000000000000";
  const { data: tenant } = await supabase.from("tenants").select("nome, segmento, termos").eq("id", escopo?.tenantId ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
  const termos = termosDoNegocio(tenant?.segmento, tenant?.termos);

  const agora = new Date();
  const dia = agora.toLocaleDateString("sv-SE", { timeZone: FUSO });
  const horaAgora = Number(agora.toLocaleString("pt-BR", { timeZone: FUSO, hour: "2-digit", hour12: false }));
  const saudacao = horaAgora < 12 ? "Bom dia" : horaAgora < 18 ? "Boa tarde" : "Boa noite";
  const primeiroNome = (escopo?.nome ?? "").trim().split(/\s+/)[0];

  const ehDono = escopo?.role === "dono";
  const [{ data: humano }, { data: pedidos, count: totalPedidos }, { data: agenda }, tarefas, { count: respostasRobo }, { data: aCobrar }, { data: perguntas, count: totalPerguntas }] = await Promise.all([
    supabase.rpc("conversas_humano_resumo", { p_tenant: escopo?.tenantId }),
    supabase.from("pedidos").select("id, numero, tipo, valor, contacts(nome)", { count: "exact" }).eq("status", "novo").order("criado_em", { ascending: true }).limit(5),
    supabase
      .from("appointments")
      .select("id, data_hora, servico, contacts(nome)")
      .neq("status", "cancelado")
      .or(veEquipe ? "id.not.is.null" : `professional_id.eq.${meuId}`)
      .gte("data_hora", `${dia}T00:00:00-03:00`)
      .lte("data_hora", `${dia}T23:59:59-03:00`)
      .order("data_hora", { ascending: true }),
    resumoTarefasCrm(supabase),
    supabase.from("messages").select("id", { count: "exact", head: true }).eq("remetente", "bot").gte("created_at", `${dia}T00:00:00-03:00`),
    ehDono ? supabase.from("fin_contas").select("valor").eq("tipo", "receber").is("pago_em", null).lte("vencimento", dia) : Promise.resolve({ data: [] as { valor: number }[] }),
    ehDono ? supabase.from("knowledge_base_sugestoes").select("id, pergunta_cliente", { count: "exact" }).eq("confirmado", false).order("created_at", { ascending: false }).limit(1) : Promise.resolve({ data: [] as { id: string; pergunta_cliente: string | null }[], count: 0 }),
  ]);

  const esperando = Number((humano as { precisam?: number } | null)?.precisam ?? 0);
  const aceitar = totalPedidos ?? 0;
  const hoje = agenda ?? [];
  const proximo = hoje.find((a) => new Date(a.data_hora) >= agora);
  const pendentes = tarefas.hoje + tarefas.atrasadas;
  const cobrar = (aCobrar ?? []).reduce((s, c) => s + Number(c.valor), 0);
  const pergunta = perguntas?.[0]?.pergunta_cliente;
  const sugestoes = [
    ...(totalPerguntas ? [{ texto: `${totalPerguntas} pergunta(s) para ensinar ao robô.`, href: "/base-conhecimento", acao: "Ensinar" }] : []),
    { texto: "Planeje o que postar nos próximos dias.", href: "/campanhas/posts", acao: "Abrir calendário" },
    { texto: "Chame quem já comprou e está há tempo sem voltar.", href: "/tarefas", acao: "Criar oportunidade" },
  ];
  const nomeDe = (c: unknown) => (c as { nome: string } | null)?.nome ?? "Contato";

  const comecar = [
    ...(esperando > 0 ? [{ texto: `${esperando} ${esperando === 1 ? "conversa esperando" : "conversas esperando"} a equipe`, href: "/conversas", acao: "Responder" }] : []),
    ...(pedidos ?? []).map((p) => ({ texto: `Aceitar ${p.tipo === "orcamento" ? "orçamento" : "pedido"} #${p.numero} · ${nomeDe(p.contacts)}`, href: "/pedidos", acao: "Abrir" })),
    ...(pendentes > 0 ? [{ texto: `${pendentes} ${pendentes === 1 ? "tarefa do CRM" : "tarefas do CRM"} para hoje ou atrasadas`, href: "/crm?view=tarefas", acao: "Ver tarefas" }] : []),
  ];

  return (
    <div>
      <Palco olho={`ivva Hoje · ${tenant?.nome ?? "painel do gestor"}`} titulo="Seu dia em" realce="uma tela" texto={<>{saudacao}{primeiroNome ? `, ${primeiroNome}` : ""}! Hoje o robô já enviou <b>{respostasRobo ?? 0}</b> resposta(s). O que precisa de você e por onde começar.</>}>
        <AbrirIvva className="btn btn-sm keep-light bg-white text-[#2b2466] hover:bg-white/90" />
        <Link href="/pedidos" className="btn-vidro">Ver aviso no celular</Link>
        <Link href="/dashboard" className="btn-vidro">Abrir Início</Link>
      </Palco>

      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <KpiCard label="Esperando a equipe" numero={esperando} icon={MessageSquare} href="/conversas" acao="Responder" accent={esperando > 0} />
        <KpiCard label="Pedidos para aceitar" numero={aceitar} icon={ClipboardList} href="/pedidos" acao="Abrir fila" accent={aceitar > 0} />
        <KpiCard label="Agenda de hoje" numero={hoje.length} icon={CalendarDays} href="/calendario" acao="Ver o dia" hint={proximo ? `Próximo às ${hora(proximo.data_hora)}` : "Nada mais para hoje"} />
        <KpiCard label="Tarefas do CRM" numero={pendentes} icon={ListChecks} href="/crm?view=tarefas" acao="Ver tarefas" hint={tarefas.atrasadas > 0 ? `${tarefas.atrasadas} ${tarefas.atrasadas === 1 ? "atrasada" : "atrasadas"}` : undefined} />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <section className="card px-5 py-4">
          <p className="mb-2 text-[14px] font-bold">Por onde começar</p>
          {comecar.length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Nada esperando você agora.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {comecar.map((c) => (
                <li key={c.texto} className="flex items-center justify-between gap-3 rounded-[10px] border border-border px-4 py-3 text-[13.5px]">
                  <span className="font-semibold">{c.texto}</span>
                  <Link href={c.href} className="btn btn-secondary btn-sm shrink-0">
                    {c.acao}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card px-5 py-4">
          <p className="mb-2 text-[14px] font-bold">{termos.agendamentos} de hoje</p>
          {hoje.length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Nada marcado para hoje.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {hoje.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 rounded-[10px] border border-border px-4 py-3 text-[13.5px]">
                  <span className="min-w-0 truncate font-semibold">
                    {nomeDe(a.contacts)}
                    {a.servico ? <span className="font-medium text-ink-soft"> · {a.servico}</span> : null}
                  </span>
                  <span className="shrink-0 text-ink-soft">{hora(a.data_hora)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {ehDono && (
        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-3">
          <section className="card px-5 py-4">
            <p className="text-[14px] font-bold">💰 Cobrar hoje</p>
            <p className="mt-1 font-display text-[24px] font-extrabold tabular-nums">{cobrar.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
            <p className="text-[12.5px] text-ink-soft">{(aCobrar ?? []).length} vencido(s) ou vencendo</p>
            <Link href="/financeiro?aba=cobranca" className="mt-2 inline-block text-[12.5px] font-bold text-purple">Abrir cobrança →</Link>
          </section>
          <section className="card px-5 py-4">
            <p className="text-[14px] font-bold">❓ Pergunta do dia</p>
            <p className="mt-1 text-[13px] leading-snug">{pergunta ? `“${pergunta}”` : "Nenhuma pergunta esperando resposta."}</p>
            <Link href="/base-conhecimento" className="mt-2 inline-block text-[12.5px] font-bold text-purple">Abrir a Base de conhecimento →</Link>
          </section>
          <section className="card px-5 py-4">
            <p className="mb-1.5 text-[14px] font-bold">✨ Sugestões da semana</p>
            <ul className="flex flex-col gap-1.5">
              {sugestoes.map((s) => (
                <li key={s.href} className="text-[12.5px] leading-snug">{s.texto} <Link href={s.href} className="font-bold text-purple">{s.acao} →</Link></li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <div className="mt-3.5">
        <AtendimentoAgora />
      </div>
    </div>
  );
}

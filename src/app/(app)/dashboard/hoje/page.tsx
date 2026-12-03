import Link from "next/link";
import { CalendarDays, ClipboardList, ListChecks, MessageSquare } from "lucide-react";
import AtendimentoAgora from "@/components/atendimento-agora";
import KpiCard from "@/components/kpi-card";
import { createClient } from "@/lib/supabase/server";
import { resumoTarefasCrm } from "@/lib/crm-tarefas";
import { obterEscopo } from "@/lib/escopo-profissional";
import { termosDoNegocio } from "@/lib/termos";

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

  const [{ data: humano }, { data: pedidos, count: totalPedidos }, { data: agenda }, tarefas] = await Promise.all([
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
  ]);

  const esperando = Number((humano as { precisam?: number } | null)?.precisam ?? 0);
  const aceitar = totalPedidos ?? 0;
  const hoje = agenda ?? [];
  const proximo = hoje.find((a) => new Date(a.data_hora) >= agora);
  const pendentes = tarefas.hoje + tarefas.atrasadas;
  const nomeDe = (c: unknown) => (c as { nome: string } | null)?.nome ?? "Contato";

  const comecar = [
    ...(esperando > 0 ? [{ texto: `${esperando} ${esperando === 1 ? "conversa esperando" : "conversas esperando"} a equipe`, href: "/conversas", acao: "Responder" }] : []),
    ...(pedidos ?? []).map((p) => ({ texto: `Aceitar ${p.tipo === "orcamento" ? "orçamento" : "pedido"} #${p.numero} · ${nomeDe(p.contacts)}`, href: "/pedidos", acao: "Abrir" })),
    ...(pendentes > 0 ? [{ texto: `${pendentes} ${pendentes === 1 ? "tarefa do CRM" : "tarefas do CRM"} para hoje ou atrasadas`, href: "/crm?view=tarefas", acao: "Ver tarefas" }] : []),
  ];

  return (
    <div>
      <section className="page-hero mb-4">
        <div className="relative z-10">
          <p className="text-[12.5px] font-bold uppercase tracking-wider text-white/60">ivva Hoje · {tenant?.nome ?? "seu negócio"}</p>
          <h1 className="mt-1 font-display text-[26px] font-extrabold text-white">
            {saudacao}
            {primeiroNome ? `, ${primeiroNome}` : ""}
          </h1>
          <p className="mt-1 max-w-[560px] text-[13.5px] text-white/75">Seu dia em uma tela: o que precisa de você e por onde começar.</p>
        </div>
      </section>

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

      <div className="mt-3.5">
        <AtendimentoAgora />
      </div>
    </div>
  );
}

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { resumoTarefasCrm } from "@/lib/crm-tarefas";
import { obterEscopo } from "@/lib/escopo-profissional";
import { termosDoNegocio } from "@/lib/termos";
import { carregarAtendimento } from "@/components/atendimento-agora";
import { formatarDuracao } from "@/lib/relatorios";

const FUSO = "America/Sao_Paulo";
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });

/** O dia do dono dentro do Início: por onde começar, agenda de hoje, cobrança, pergunta e sugestões. Só mostra dado real do negócio. */
export default async function InicioHoje({ esperando = 0 }: { esperando?: number }) {
  const supabase = await createClient();
  const escopo = await obterEscopo(supabase);
  const veEquipe = escopo?.role === "dono" || Boolean(escopo?.veEquipe);
  const meuId = escopo?.professionalId ?? "00000000-0000-0000-0000-000000000000";
  const { data: tenant } = await supabase.from("tenants").select("nome, segmento, termos").eq("id", escopo?.tenantId ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
  const termos = termosDoNegocio(tenant?.segmento, tenant?.termos);

  const agora = new Date();
  const dia = agora.toLocaleDateString("sv-SE", { timeZone: FUSO });

  const ehDono = escopo?.role === "dono";
  const [{ data: pedidos }, { data: agenda }, tarefas, { data: aCobrar }, { data: perguntas, count: totalPerguntas }] = await Promise.all([
    supabase.from("pedidos").select("id, numero, tipo, valor, contacts(nome)").eq("status", "novo").order("criado_em", { ascending: true }).limit(5),
    supabase
      .from("appointments")
      .select("id, data_hora, servico, contacts(nome)")
      .neq("status", "cancelado")
      .or(veEquipe ? "id.not.is.null" : `professional_id.eq.${meuId}`)
      .gte("data_hora", `${dia}T00:00:00-03:00`)
      .lte("data_hora", `${dia}T23:59:59-03:00`)
      .order("data_hora", { ascending: true }),
    resumoTarefasCrm(supabase),
    ehDono ? supabase.from("fin_contas").select("valor").eq("tipo", "receber").is("pago_em", null).lte("vencimento", dia) : Promise.resolve({ data: [] as { valor: number }[] }),
    ehDono ? supabase.from("knowledge_base_sugestoes").select("id, pergunta_cliente", { count: "exact" }).eq("confirmado", false).order("created_at", { ascending: false }).limit(1) : Promise.resolve({ data: [] as { id: string; pergunta_cliente: string | null }[], count: 0 }),
  ]);

  // A mesma conta do cartão "Responder quem está esperando": equipe a atender OU sem resposta há mais de 5 min.
  const atendimento = await carregarAtendimento().catch(() => null);
  const espera = Math.max(esperando, atendimento?.semResposta ?? 0);
  const hoje = agenda ?? [];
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
    ...(espera > 0 ? [{ texto: `${espera} ${espera === 1 ? "pessoa espera" : "pessoas esperam"} sua resposta${atendimento?.maiorEspera ? ` · há ${formatarDuracao(atendimento.maiorEspera)}` : ""}`, href: "/conversas", acao: "Responder" }] : []),
    ...(pedidos ?? []).map((p) => ({ texto: `Aceitar ${p.tipo === "orcamento" ? "orçamento" : "pedido"} #${p.numero} · ${nomeDe(p.contacts)}`, href: "/pedidos", acao: "Abrir" })),
    ...(pendentes > 0 ? [{ texto: `${pendentes} ${pendentes === 1 ? "tarefa do CRM" : "tarefas do CRM"} para hoje ou atrasadas`, href: "/crm?view=tarefas", acao: "Ver tarefas" }] : []),
  ];

  return (
    <div>
      <div className="grid gap-3.5 lg:grid-cols-2">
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

    </div>
  );
}

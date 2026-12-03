import { createClient } from "@/lib/supabase/server";
import { LineAreaChart, HBarList, VBarChart, StatusTile, CardVazio } from "@/components/charts";
import { FeatureLock } from "@/components/feature-lock";
import { temRecurso, nomePlano } from "@/lib/planos";
import PrimeirosPassos, { BoasVindasGuiado } from "@/components/primeiros-passos";
import BoasVindasVideo from "@/components/ajuda/boas-vindas-video";
import IvvaEmNumeros from "@/components/ivva-em-numeros";
import ResultadoEmReais from "@/components/resultado-em-reais";
import AtendimentoAgora from "@/components/atendimento-agora";
import { termosDoNegocio } from "@/lib/termos";
import KpiCard from "@/components/kpi-card";
import Link from "next/link";
import GraficosDoNegocio, { AcoesDoDia } from "@/components/inicio-negocio";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import { CalendarDays, ClipboardList, MessageSquare, Users, Wallet } from "lucide-react";

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ "boas-vindas"?: string }> }) {
  const boasVindas = (await searchParams)["boas-vindas"] === "1";
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase
    .from("users")
    .select("nome, role, tenant_id, tenants(nome, plano, segmento, termos)")
    .eq("id", user?.id ?? "")
    .maybeSingle();
  const plano = (perfil?.tenants as unknown as { plano: string } | null)?.plano ?? "essencial";
  const tenantTermos = perfil?.tenants as unknown as { segmento: string | null; termos: unknown } | null;
  const termos = termosDoNegocio(tenantTermos?.segmento, tenantTermos?.termos);
  const temSac = temRecurso(plano, "sac_avaliacoes");
  const ehDono = perfil?.role === "dono";
  const primeiroNome = (perfil?.nome ?? "").trim().split(/\s+/)[0] || "";
  const nomeNegocio = (perfil?.tenants as unknown as { nome: string } | null)?.nome ?? "";
  const hora = Number(new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
  const saudacao = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";

  const now = new Date();
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const inicio14dias = new Date(now);
  inicio14dias.setDate(inicio14dias.getDate() - 13);
  inicio14dias.setHours(0, 0, 0, 0);

  const [
    { count: conversas },
    { count: contatos },
    { count: agendamentos },
    { data: pagamentos },
    { data: proximos },
    { data: conversasRecentes },
    { data: funnelStages },
    { data: contatosFunil },
    { count: chamadosAbertos },
    { count: aguardandoHumano },
    { data: reviews },
    { count: intervencoesHumanas },
  ] = await Promise.all([
    supabase
      .from("conversations")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfMonth.toISOString()),
    supabase.from("contacts").select("*", { count: "exact", head: true }),
    supabase
      .from("appointments")
      .select("*", { count: "exact", head: true })
      .eq("status", "agendado")
      .gte("data_hora", new Date().toISOString()),
    supabase
      .from("payments")
      .select("valor_total")
      .gte("created_at", startOfMonth.toISOString()),
    supabase
      .from("appointments")
      .select("id, data_hora, status, contacts(nome)")
      .eq("status", "agendado")
      .gte("data_hora", new Date().toISOString())
      .order("data_hora", { ascending: true })
      .limit(6),
    supabase
      .from("conversations")
      .select("created_at")
      .gte("created_at", inicio14dias.toISOString()),
    supabase.from("funnel_stages").select("key, label, posicao").order("posicao"),
    supabase.from("contacts").select("status_funil"),
    // Central de SAC e avaliações são recurso do plano Profissional+ — no
    // Essencial nem busca esses dados, pra seção bloqueada nunca ter
    // informação real do tenant, só o esqueleto genérico.
    temSac
      ? supabase
          .from("help_requests")
          .select("*", { count: "exact", head: true })
          .neq("status", "resolvido")
      : Promise.resolve({ count: 0 }),
    temSac
      ? supabase.rpc("conversas_humano_resumo", { p_tenant: perfil?.tenant_id }).then(({ data }) => ({ count: Number((data as { precisam?: number } | null)?.precisam ?? 0) }))
      : Promise.resolve({ count: 0 }),
    temSac ? supabase.from("reviews").select("nota") : Promise.resolve({ data: [] }),
    temSac
      ? supabase
          .from("conversations")
          .select("*", { count: "exact", head: true })
          .not("handoff_em", "is", null)
          .gte("handoff_em", startOfMonth.toISOString())
      : Promise.resolve({ count: 0 }),
  ]);

  const faturamentoMes = (pagamentos ?? []).reduce(
    (soma, p) => soma + Number(p.valor_total ?? 0),
    0,
  );

  const money = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  // Atendimentos por dia — últimos 14 dias, sempre com todos os dias
  // presentes (0 quando não teve conversa nova) pra linha não ficar
  // torta por causa de buracos.
  const porDia = new Map<string, number>();
  for (let i = 0; i < 14; i++) {
    const d = new Date(inicio14dias);
    d.setDate(d.getDate() + i);
    porDia.set(d.toISOString().slice(0, 10), 0);
  }
  for (const c of conversasRecentes ?? []) {
    const chave = c.created_at.slice(0, 10);
    if (porDia.has(chave)) porDia.set(chave, (porDia.get(chave) ?? 0) + 1);
  }
  const pontosLinha = [...porDia.entries()].map(([data, valor]) => ({
    rotulo: new Date(data + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
    valor,
  }));

  const { tipo } = await carregarTipoNegocio(supabase);
  const { count: pedidos30 } = await supabase.from("pedidos").select("id", { count: "exact", head: true }).gte("criado_em", new Date(now.valueOf() - 30 * 86400000).toISOString()).neq("tipo", "orcamento").not("status", "in", "(cancelado,recusado)");

  // Funil do CRM — na ordem configurada pelo dono, contando quantos
  // contatos estão em cada etapa agora.
  const contagemFunil = new Map<string, number>();
  for (const c of contatosFunil ?? []) {
    contagemFunil.set(c.status_funil, (contagemFunil.get(c.status_funil) ?? 0) + 1);
  }
  const etapasFunil = (funnelStages ?? []).map((f) => ({
    rotulo: f.label,
    valor: contagemFunil.get(f.key) ?? 0,
  }));

  // Atendimentos por dia da semana — média das últimas 4 semanas, pra
  // mostrar em que dia o negócio mais recebe gente.
  const inicio4semanas = new Date(now);
  inicio4semanas.setDate(inicio4semanas.getDate() - 27);
  const porDiaSemana = [0, 0, 0, 0, 0, 0, 0];
  for (const c of conversasRecentes ?? []) {
    const d = new Date(c.created_at);
    if (d >= inicio4semanas) porDiaSemana[d.getDay()]++;
  }
  const itensDiaSemana = DIAS_SEMANA.map((rotulo, i) => ({ rotulo, valor: porDiaSemana[i] }));

  const notas = (reviews ?? []).map((r) => r.nota).filter((n): n is number => n !== null);
  const mediaNotas = notas.length ? (notas.reduce((s, n) => s + n, 0) / notas.length).toFixed(1) : "—";

  const percentualNaoAtendido =
    conversas && conversas > 0
      ? Math.round(((intervencoesHumanas ?? 0) / conversas) * 100)
      : 0;

  return (
    <div>
      <section className="page-hero mb-4">
        <div className="relative z-10">
          <p className="text-[12.5px] font-bold uppercase tracking-wider text-white/60">{nomeNegocio || "Seu negócio"}</p>
          <h1 className="mt-1 font-display text-[26px] font-extrabold text-white">
            {saudacao}
            {primeiroNome ? `, ${primeiroNome}` : ""}
          </h1>
          <p className="mt-1 max-w-[560px] text-[13.5px] text-white/75">
            Aqui está o resultado do mês e o que o seu robô fez por você, em linguagem de dono de negócio.
          </p>
        </div>
      </section>

      {ehDono && <BoasVindasGuiado termos={termos} nome={primeiroNome} />}

      {ehDono && <BoasVindasVideo forcar={boasVindas} />}

      {ehDono && <PrimeirosPassos termos={termos} />}

      {ehDono && (
        <IvvaEmNumeros
          conversas={conversas ?? 0}
          intervencoes={intervencoesHumanas ?? 0}
          agendamentosFuturos={agendamentos ?? 0}
          faturamento={faturamentoMes}
          plano={plano}
          rotuloAgendamentos={termos.agendamentosFuturos}
        />
      )}

      {ehDono && <ResultadoEmReais inicioMes={startOfMonth.toISOString()} />}

      <AcoesDoDia tipo={tipo} esperando={temSac ? aguardandoHumano ?? 0 : 0} />

      <div className="mb-4">
        <AtendimentoAgora />
      </div>

      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
        <KpiCard label="Conversas este mês" numero={conversas ?? 0} icon={MessageSquare} spark={pontosLinha.map((p) => p.valor)} href={ehDono ? "/conversas/desempenho" : "/conversas"} acao="Ver desempenho" />
        <KpiCard label="Contatos no CRM" numero={contatos ?? 0} icon={Users} href="/crm" acao="Abrir CRM" />
        {tipo !== "produtos" && <KpiCard label={termos.agendamentosFuturos} numero={agendamentos ?? 0} icon={CalendarDays} href="/calendario" acao="Abrir agenda" />}
        {tipo !== "servicos" && <KpiCard label="Pedidos em 30 dias" numero={pedidos30 ?? 0} icon={ClipboardList} href="/pedidos" acao="Ver pedidos" />}
        {/* Valores do negócio são do administrador. */}
        {ehDono && <KpiCard label="Faturamento do mês" value={money.format(faturamentoMes)} icon={Wallet} accent href="/financeiro" acao="Abrir financeiro" />}
      </div>

      <div className="mt-4 grid gap-3.5 lg:grid-cols-[1.4fr_1fr]">
        <div className="card px-5 py-4">
          <p className="mb-0.5 text-[14px] font-bold">Atendimentos por dia</p>
          <p className="mb-3 text-[12px] text-ink-faint">Últimos 14 dias · novas conversas</p>
          <LineAreaChart pontos={pontosLinha} />
        </div>

        <div className="card px-5 py-4">
          <p className="mb-0.5 text-[14px] font-bold">Atendimentos por dia da semana</p>
          <p className="mb-3 text-[12px] text-ink-faint">Últimas 4 semanas</p>
          <VBarChart itens={itensDiaSemana} />
        </div>
      </div>

      <GraficosDoNegocio tipo={tipo} ehDono={ehDono} />

      <div className="mt-3.5">
        <div className="card px-5 py-4">
          <Link href="/crm" className="btn btn-secondary btn-sm float-right">Abrir CRM →</Link>
          <p className="mb-0.5 text-[14px] font-bold">Funil do CRM</p>
          <p className="mb-3 text-[12px] text-ink-faint">Contatos por etapa agora</p>
          {etapasFunil.length === 0 ? (
            <CardVazio texto="Ainda sem etapas de funil configuradas." />
          ) : (
            <HBarList itens={etapasFunil} corDestaqueIdx={etapasFunil.length - 1} />
          )}
        </div>

      </div>

      <div className="mt-3.5 grid gap-3.5 md:grid-cols-3">
        <FeatureLock
          liberado={temSac}
          titulo="Central de atendimento"
          planoNecessario={nomePlano("profissional")}
          variante="cards"
          className="px-5 py-4.5"
        >
          <div className="card h-full px-5 py-4">
          <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[13px] font-bold">Central de atendimento</p>
              <Link href="/sac" className="text-[12px] font-bold text-purple">Abrir SAC →</Link>
            </div>
          <div className="grid grid-cols-2 gap-4">
            <Link href="/sac" className="rounded-lg hover:bg-surface-soft"><StatusTile
              label="Chamados abertos"
              valor={chamadosAbertos ?? 0}
              tom={(chamadosAbertos ?? 0) > 0 ? "critico" : "bom"}
            /></Link>
            <Link href="/conversas" className="rounded-lg hover:bg-surface-soft"><StatusTile
              label="Esperam sua resposta"
              valor={aguardandoHumano ?? 0}
              tom={(aguardandoHumano ?? 0) > 0 ? "atencao" : "bom"}
            /></Link>
            <Link href="/conversas/desempenho" className="rounded-lg hover:bg-surface-soft"><StatusTile
              label="Intervenções humanas (mês)"
              valor={intervencoesHumanas ?? 0}
              tom="neutro"
            /></Link>
            <Link href="/base-conhecimento" className="rounded-lg hover:bg-surface-soft"><StatusTile
              label="% não atendido pelo robô"
              valor={`${percentualNaoAtendido}%`}
              tom={percentualNaoAtendido > 20 ? "atencao" : "bom"}
            /></Link>
          </div>
          </div>
        </FeatureLock>
        <FeatureLock
          liberado={temSac}
          titulo="Satisfação média"
          planoNecessario={nomePlano("profissional")}
          variante="cards"
          className="px-5 py-4.5"
        >
          <div className="card h-full px-5 py-4">
            <StatusTile label="Satisfação média" valor={mediaNotas === "—" ? "—" : `${mediaNotas} ★`} tom="neutro" />
            <p className="mt-1.5 text-[11.5px] text-ink-faint">
              {notas.length} {notas.length === 1 ? "avaliação recebida" : "avaliações recebidas"}
            </p>
            <Link href="/sac" className="mt-2 inline-block text-[12px] font-bold text-purple">Ver avaliações →</Link>
          </div>
        </FeatureLock>
        {ehDono && (
        <div className="card h-full px-5 py-4">
          <StatusTile label="Faturamento do mês" valor={money.format(faturamentoMes)} tom="bom" />
          <p className="mt-1.5 text-[11.5px] text-ink-faint">Somando toda a equipe</p>
          <Link href="/financeiro" className="mt-2 inline-block text-[12px] font-bold text-purple">Abrir financeiro →</Link>
        </div>
        )}
      </div>

      {tipo !== "produtos" && (
      <div className="card mt-3.5 px-5 py-4">
        <Link href="/calendario" className="btn btn-secondary btn-sm float-right">Agenda →</Link>
        <p className="mb-1 text-[14px] font-bold">Próximos agendamentos</p>
        <p className="mb-4 text-[12px] text-ink-faint">
          Os 6 mais próximos, de todos os profissionais.
        </p>

        {!proximos || proximos.length === 0 ? (
          <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">
            Ainda sem agendamentos. Assim que o WhatsApp começar a marcar
            horários, eles aparecem aqui.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {proximos.map((ag) => (
              <li
                key={ag.id}
                className="flex items-center justify-between rounded-[10px] border border-border px-4 py-3 text-[13.5px]"
              >
                <span className="font-semibold">
                  {(ag.contacts as unknown as { nome: string } | null)
                    ?.nome ?? "Contato"}
                </span>
                <span className="text-ink-soft">
                  {new Date(ag.data_hora).toLocaleString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      )}
    </div>
  );
}

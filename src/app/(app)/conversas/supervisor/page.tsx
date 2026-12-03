import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import Guia from "@/components/guia";
import PageHeader from "@/components/page-header";
import KpiCard from "@/components/kpi-card";
import { createClient } from "@/lib/supabase/server";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import { formatarDuracao, mediana } from "@/lib/relatorios";
import { lerRegrasEquipe } from "@/lib/supervisor";
import { salvarRegrasEquipe } from "./actions";

export const dynamic = "force-dynamic";

const OPCOES = {
  resposta_min: [5, 10, 15, 30, 60],
  pedido_min: [5, 10, 15, 30, 60],
  confirmar_horas: [2, 12, 24, 48],
};

function Dica({ texto }: { texto: string }) {
  return (
    <span title={texto} tabIndex={0} aria-label={texto} className="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-purple/60 text-[10px] font-extrabold text-purple">?</span>
  );
}

function Selecao({ nome, rotulo, dica, sufixo, valor }: { nome: keyof typeof OPCOES; rotulo: string; dica: string; sufixo: string; valor: number }) {
  return (
    <label className="block text-[12.5px] font-semibold">
      {rotulo}
      <Dica texto={dica} />
      <select name={nome} defaultValue={valor} className="select mt-1 w-full">
        {[...new Set([...OPCOES[nome], valor])].sort((a, b) => a - b).map((n) => (
          <option key={n} value={n}>{n} {sufixo}</option>
        ))}
      </select>
    </label>
  );
}

export default async function SupervisorPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, tenant_id").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/conversas");

  const desde = new Date(new Date().valueOf() - 30 * 86400000).toISOString();
  const [{ data: equipe }, { data: conversas }, { data: bot }, negocio, { data: reviews }, { data: humano }, { data: pedidosNovos }] = await Promise.all([
    supabase.from("users").select("id, nome, role").order("nome"),
    supabase.from("conversations").select("id, assigned_user_id, status, created_at").gte("created_at", desde).order("created_at", { ascending: false }).limit(500),
    supabase.from("bot_settings").select("supervisor_config").maybeSingle(),
    carregarTipoNegocio(supabase),
    supabase.from("reviews").select("nota").gte("created_at", desde),
    supabase.rpc("conversas_humano_resumo", { p_tenant: perfil.tenant_id }),
    supabase.from("pedidos").select("id, criado_em, assumido_por").eq("status", "novo"),
  ]);
  const regras = lerRegrasEquipe((bot as { supervisor_config?: unknown } | null)?.supervisor_config);

  const ids = (conversas ?? []).map((c) => c.id);
  const { data: msgs } = ids.length
    ? await supabase.from("messages").select("conversation_id, remetente, created_at").in("conversation_id", ids.slice(0, 200)).order("created_at", { ascending: true }).limit(6000)
    : { data: [] as { conversation_id: string; remetente: string; created_at: string }[] };

  // Tempo até a primeira resposta de uma pessoa, por conversa.
  const pergunta = new Map<string, number>();
  const tempo = new Map<string, number>();
  for (const m of msgs ?? []) {
    const t = new Date(m.created_at).getTime();
    if (m.remetente === "contato") {
      if (!pergunta.has(m.conversation_id)) pergunta.set(m.conversation_id, t);
    } else if (m.remetente === "humano" && pergunta.has(m.conversation_id) && !tempo.has(m.conversation_id)) {
      tempo.set(m.conversation_id, (t - pergunta.get(m.conversation_id)!) / 1000);
    }
  }
  const dentro = [...tempo.values()].filter((s) => s <= regras.resposta_min * 60).length;
  const esperando = Number((humano as { precisam?: number } | null)?.precisam ?? 0);
  const notas = (reviews ?? []).map((r) => r.nota).filter((n): n is number => n !== null);
  const parados = (pedidosNovos ?? []).filter((p) => new Date().valueOf() - new Date(p.criado_em).getTime() > regras.pedido_min * 60000).length;

  const pessoas = (equipe ?? []).map((u) => {
    const minhas = (conversas ?? []).filter((c) => c.assigned_user_id === u.id);
    const meus = minhas.map((c) => tempo.get(c.id)).filter((n): n is number => n !== undefined);
    return { ...u, atendimentos: minhas.length, abertas: minhas.filter((c) => c.status === "humano").length, resposta: mediana(meus) };
  });
  const semDono = (conversas ?? []).filter((c) => c.status === "humano" && !c.assigned_user_id).length;
  const horas = Array.from({ length: 24 }, () => 0);
  for (const c of conversas ?? []) horas[Number(new Date(c.created_at).toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }))]++;
  const faixas = [8, 10, 12, 14, 16, 18, 20].map((h) => ({ h, v: horas[h] + horas[h + 1] }));
  const maior = Math.max(...faixas.map((f) => f.v), 1);

  return (
    <div>
      <PageHeader icon={Users} title="Supervisor" subtitle="Para o administrador: como a equipe está atendendo. Últimos 30 dias." actions={<Link href="/equipe" className="btn btn-secondary btn-sm">Equipe</Link>} />
      <Guia
        id="supervisor"
        titulo="Como acompanhar a equipe"
        texto="Funciona para quem trabalha sozinho e para equipes maiores. Passe o mouse no ? para entender cada regra."
        passos={[
          { titulo: "Quem espera", texto: "Comece pelos clientes aguardando resposta." },
          { titulo: "Por pessoa", texto: "Veja quem assumiu conversas e o tempo de resposta." },
          { titulo: "Regras", texto: "Defina o prazo que você considera bom." },
        ]}
        atalhos={[{ href: "/conversas", label: "Abrir a caixa" }, { href: "/conversas/desempenho", label: "Ver desempenho" }]}
      />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <KpiCard label="Esperando a equipe" numero={esperando} href="/conversas" acao="Responder" accent={esperando > 0} />
        <KpiCard label="Primeira resposta da equipe" value={formatarDuracao(mediana([...tempo.values()]))} hint={`Meta: até ${regras.resposta_min} min`} href="/conversas/desempenho" acao="Ver desempenho" />
        <KpiCard label="Dentro do prazo" value={tempo.size ? `${Math.round((dentro / tempo.size) * 100)}%` : "—"} hint={`${tempo.size} conversas com resposta da equipe`} />
        <KpiCard label="Nota dos clientes" value={notas.length ? (notas.reduce((s, n) => s + n, 0) / notas.length).toFixed(1) + " ★" : "—"} hint={`${notas.length} avaliações`} href="/sac" acao="Ler avaliações" />
      </div>

      {(parados > 0 || semDono > 0) && (
        <p className="card mt-3.5 border-l-4 border-l-coral px-5 py-3 text-[13px] font-semibold">
          {parados > 0 && <>{parados} pedido{parados === 1 ? "" : "s"} sem aceite há mais de {regras.pedido_min} min. <Link href="/pedidos" className="text-purple">Abrir pedidos →</Link> </>}
          {semDono > 0 && <>{semDono} conversa{semDono === 1 ? "" : "s"} com a equipe sem responsável. <Link href="/conversas" className="text-purple">Distribuir →</Link></>}
        </p>
      )}

      <h2 className="mb-2 mt-4 text-[15px] font-extrabold">Desempenho de cada pessoa</h2>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {pessoas.map((p) => (
          <section key={p.id} className="card card-lift px-4 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#2fbf9f] to-[#8b7fe8] text-[14px] font-extrabold text-white">{p.nome.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-bold">{p.nome}</p>
                <p className="text-[12px] text-ink-soft">{p.role === "dono" ? "Administrador" : "Usuário"}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                ["Conversas", String(p.atendimentos)],
                ["Com a pessoa", String(p.abertas)],
                ["1ª resposta", formatarDuracao(p.resposta)],
              ].map(([r, v]) => (
                <div key={r} className="rounded-lg bg-surface-soft px-2 py-2">
                  <p className="text-[10.5px] font-bold uppercase text-ink-faint">{r}</p>
                  <p className="text-[14px] font-extrabold">{v}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <section className="card px-5 py-4">
          <p className="text-[14px] font-bold">Melhores horários</p>
          <p className="mb-3 text-[12px] text-ink-faint">Quando chegam mais conversas: escale quem atende.</p>
          <div className="flex h-[140px] items-end gap-2">
            {faixas.map((f) => (
              <div key={f.h} className="flex flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] font-bold">{f.v}</span>
                <span className="w-full rounded-t-md bg-gradient-to-t from-[#2fbf9f] to-[#8b7fe8]" style={{ height: `${Math.max(4, (f.v / maior) * 95)}px` }} />
                <span className="text-[11px] text-ink-faint">{f.h}h</span>
              </div>
            ))}
          </div>
        </section>

        <form action={salvarRegrasEquipe} className="card flex flex-col gap-3 px-5 py-4">
          <p className="text-[14px] font-bold">Regras de acompanhamento</p>
          <Selecao nome="resposta_min" valor={regras.resposta_min} rotulo="Prazo para a equipe responder" dica="Usado para calcular quantas conversas foram respondidas no prazo." sufixo="min" />
          {negocio.temProdutos && <Selecao nome="pedido_min" valor={regras.pedido_min} rotulo="Destacar pedido sem aceite depois de" dica="Pedidos parados além desse tempo aparecem em destaque aqui." sufixo="min" />}
          {negocio.temServicos && <Selecao nome="confirmar_horas" valor={regras.confirmar_horas} rotulo="Confirmar horário com antecedência de" dica="Referência para a equipe confirmar os horários marcados." sufixo="horas" />}
          {!negocio.temProdutos && <input type="hidden" name="pedido_min" value={regras.pedido_min} />}
          {!negocio.temServicos && <input type="hidden" name="confirmar_horas" value={regras.confirmar_horas} />}
          <button className="btn btn-primary btn-md self-start">Salvar regras</button>
        </form>
      </div>
    </div>
  );
}

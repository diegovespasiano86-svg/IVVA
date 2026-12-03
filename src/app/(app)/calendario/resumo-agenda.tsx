import Link from "next/link";
import KpiCard from "@/components/kpi-card";
import { createClient } from "@/lib/supabase/server";
import type { TipoNegocio } from "@/lib/tipo-negocio";

const FUSO = "America/Sao_Paulo";

/** Cartões do topo da agenda: serviços marcados e, para quem vende produto, entregas e retiradas. */
export async function ResumoAgenda({ tipo }: { tipo: TipoNegocio }) {
  const supabase = await createClient();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: FUSO });
  const [{ count: doDia }, { count: futuros }, { count: entregas }, { count: retiradas }] = await Promise.all([
    supabase.from("appointments").select("id", { count: "exact", head: true }).neq("status", "cancelado").gte("data_hora", `${hoje}T00:00:00-03:00`).lte("data_hora", `${hoje}T23:59:59-03:00`),
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("status", "agendado").gte("data_hora", new Date().toISOString()),
    supabase.from("pedidos").select("id", { count: "exact", head: true }).in("status", ["novo", "em_preparo", "pronto"]).eq("entrega_tipo", "entrega"),
    supabase.from("pedidos").select("id", { count: "exact", head: true }).in("status", ["novo", "em_preparo", "pronto"]).neq("entrega_tipo", "entrega"),
  ]);
  return (
    <div className="mb-4 grid grid-cols-2 gap-3.5 md:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
      {tipo !== "produtos" && <KpiCard label="📅 Serviços hoje" numero={doDia ?? 0} href="#agenda" acao="Ver na agenda" />}
      {tipo !== "produtos" && <KpiCard label="📅 Serviços marcados" numero={futuros ?? 0} href="#agenda" acao="Ver próximos" />}
      {tipo !== "servicos" && <KpiCard label="🛵 Entregas em aberto" numero={entregas ?? 0} href="/pedidos" acao="Abrir pedidos" />}
      {tipo !== "servicos" && <KpiCard label="🛍️ Retiradas em aberto" numero={retiradas ?? 0} href="/pedidos" acao="Abrir pedidos" />}
    </div>
  );
}

/** Lista separada do que é produto: não se mistura com os horários de serviço do calendário. */
export async function SaidasDeProdutos() {
  const supabase = await createClient();
  const { data } = await supabase.from("pedidos").select("id, numero, status, entrega_tipo, endereco, contacts(nome)").in("status", ["novo", "em_preparo", "pronto"]).order("criado_em", { ascending: true }).limit(12);
  return (
    <section className="card mb-4 px-5 py-4">
      <p className="text-[14px] font-bold">Entregas e retiradas de produtos</p>
      <p className="mb-2 text-[12px] text-ink-faint">
        <span className="font-bold text-[#a35f00]">Laranja: entrega</span> · <span className="font-bold text-teal">Verde: retirada</span> · No calendário abaixo ficam os horários de serviço.
      </p>
      {(data ?? []).length === 0 ? (
        <p className="rounded-[10px] bg-surface-soft px-4 py-5 text-center text-[13px] text-ink-faint">Nenhum pedido esperando sair.</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {(data ?? []).map((p) => {
            const entrega = p.entrega_tipo === "entrega";
            return (
              <li key={p.id}>
                <Link href="/pedidos" className={`flex items-center gap-3 rounded-[10px] border border-l-4 border-border px-3.5 py-2.5 text-[13px] ${entrega ? "border-l-amber" : "border-l-teal"}`}>
                  <span aria-hidden>{entrega ? "🛵" : "🛍️"}</span>
                  <span className="min-w-0 flex-1 truncate"><b>#{p.numero} · {(p.contacts as unknown as { nome: string } | null)?.nome ?? "Contato"}</b><span className="text-ink-soft"> · {entrega ? p.endereco || "entrega" : "retirada"}</span></span>
                  <span className="shrink-0 text-[11.5px] font-bold text-purple">{p.status === "novo" ? "Aceitar" : p.status === "pronto" ? "Pronto" : "Em preparo"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

import Guia from "@/components/guia";
import EmptyState from "@/components/empty-state";
import PageHeader from "@/components/page-header";
import { ListChecks } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { criarTarefa } from "./actions";
import StatusSelect from "./status-select";

const MOTIVOS: Record<string, string> = {
  upsell: "Upsell",
  cross_sell: "Cross-sell",
  prazo_vencido: "Prazo vencido",
};

export default async function TarefasPage() {
  const supabase = await createClient();

  const [{ data: tarefas }, { data: contatos }] = await Promise.all([
    supabase
      .from("outreach_tasks")
      .select("id, motivo, mensagem_enviada, status, created_at, contacts(nome)")
      .order("created_at", { ascending: false }),
    supabase.from("contacts").select("id, nome").order("nome"),
  ]);

  const pendentes = (tarefas ?? []).filter((t) => t.status === "pendente");

  const inicioSemana = new Date();
  inicioSemana.setDate(inicioSemana.getDate() - 6);
  inicioSemana.setHours(0, 0, 0, 0);
  const estaSemana = (tarefas ?? []).filter(
    (t) => new Date(t.created_at) >= inicioSemana,
  );
  const responderam = estaSemana.filter(
    (t) => t.status === "respondeu" || t.status === "agendado",
  ).length;
  const taxaResposta = estaSemana.length
    ? Math.round((responderam / estaSemana.length) * 100)
    : 0;
  const agendamentosGerados = estaSemana.filter(
    (t) => t.status === "agendado",
  ).length;

  return (
    <div>
      <PageHeader icon={ListChecks} title="Oportunidades de venda" subtitle={<>{pendentes.length} pendentes de {tarefas?.length ?? 0} no total.</>} actions={<><form
          action={criarTarefa}
          className="card flex flex-wrap items-end gap-2 px-3.5 py-3"
        >
          <div>
            <label htmlFor="contact_id" className="!mb-1">
              Cliente
            </label>
            <select
              id="contact_id"
              name="contact_id"
              required
              className="select w-[150px]"
            >
              <option value="">Selecione…</option>
              {(contatos ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="motivo" className="!mb-1">
              Motivo
            </label>
            <select
              id="motivo"
              name="motivo"
              required
              className="select w-[130px]"
            >
              <option value="">Selecione…</option>
              {Object.entries(MOTIVOS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="mensagem_enviada" className="!mb-1">
              Mensagem (opcional)
            </label>
            <input
              id="mensagem_enviada"
              name="mensagem_enviada"
              placeholder="Oferecer assinatura mensal"
              className="input w-[200px]"
            />
          </div>
          <button
            type="submit"
            className="btn bg-ink px-4 py-2 text-[12.5px] text-white"
          >
            + Nova tarefa
          </button>
        </form></>} />

      <Guia
        id="oportunidades"
        titulo={"Vender mais para quem já confia em você"}
        texto={"Chamar quem já comprou costuma ser mais barato do que buscar gente nova. Escolha o cliente, o motivo e escreva a mensagem."}
        passos={[{ titulo: "Upsell", texto: "Oferecer uma versão maior ou melhor do que a pessoa já compra." }, { titulo: "Cross-sell", texto: "Oferecer um item que combina com o que a pessoa já compra." }, { titulo: "Retorno", texto: "Chamar quem já deveria ter comprado ou voltado." }]}
        atalhos={[{ href: "/crm", label: "Abrir o CRM" }, { href: "/conversas", label: "Ver conversas" }]}
      />

      <div className="mb-5 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="card px-5 py-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
            Contatos esta semana
          </p>
          <p className="font-display text-[26px] font-extrabold">
            {estaSemana.length}
          </p>
        </div>
        <div className="card px-5 py-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
            Responderam
          </p>
          <p className="font-display text-[26px] font-extrabold text-teal">
            {responderam}{" "}
            <span className="text-[15px] font-semibold text-ink-faint">
              ({taxaResposta}%)
            </span>
          </p>
        </div>
        <div className="card px-5 py-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
            Agendamentos gerados
          </p>
          <p className="font-display text-[26px] font-extrabold text-purple">
            {agendamentosGerados}
          </p>
        </div>
      </div>

      {!tarefas || tarefas.length === 0 ? (
        <div className="card">
          <EmptyState icon={ListChecks} title="Nenhuma tarefa por aqui" text={"Nenhuma tarefa ainda. Quando o robô identificar oportunidade de upsell ou cliente com prazo vencido, aparece aqui."} />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {tarefas.map((t) => {
            const contato = t.contacts as unknown as { nome: string } | null;
            return (
              <div
                key={t.id}
                className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-bold">
                      {contato?.nome ?? "Cliente"}
                    </span>
                    <span className="rounded-full bg-surface-soft px-2 py-0.5 text-[10.5px] font-bold text-ink-soft">
                      {MOTIVOS[t.motivo] ?? t.motivo}
                    </span>
                  </div>
                  {t.mensagem_enviada && (
                    <p className="mt-1 text-[12.5px] text-ink-faint">
                      &rarr; {t.mensagem_enviada}
                    </p>
                  )}
                </div>

                <StatusSelect id={t.id} status={t.status} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

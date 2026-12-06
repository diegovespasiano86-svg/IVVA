import Guia from "@/components/guia";
import EmptyState from "@/components/empty-state";
import PageHeader from "@/components/page-header";
import SubAbas from "@/components/sub-abas";
import { ListChecks } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import AssistenteOportunidade from "./assistente";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import { explicacoesOp, MOTIVOS_OP } from "@/lib/oportunidades";
import StatusSelect from "./status-select";

const MOTIVOS: Record<string, string> = MOTIVOS_OP;

export default async function TarefasPage() {
  const supabase = await createClient();

  const [{ data: tarefas }, { data: contatos }] = await Promise.all([
    supabase
      .from("outreach_tasks")
      .select("id, motivo, mensagem_enviada, status, created_at, contacts(nome)")
      .order("created_at", { ascending: false }),
    supabase.from("contacts").select("id, nome, telefone").order("nome").limit(2000),
  ]);

  const { tipo } = await carregarTipoNegocio(supabase);
  const tipos = explicacoesOp(tipo);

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
      <SubAbas rotulo="Áreas de clientes" abas={[{ href: "/clientes", rotulo: "Lista" }, { href: "/crm", rotulo: "Funil" }, { href: "/tarefas", rotulo: "Oportunidades" }, { href: "/clientes/etiquetas", rotulo: "Etiquetas" }, { href: "/clientes/listas", rotulo: "Listas" }]} ativa="/tarefas" />
      <PageHeader icon={ListChecks} title="Oportunidades de venda" subtitle={<>{pendentes.length} pendentes de {tarefas?.length ?? 0} no total.</>} />

      <Guia
        id="oportunidades"
        titulo="Vender mais para quem já confia em você"
        texto="Chamar quem já comprou costuma ser mais barato do que buscar gente nova. A ivva olha o histórico e ajuda a escrever a mensagem."
        passos={tipos.map((t) => ({ titulo: t.nome, texto: `${t.texto} Exemplo: ${t.exemplo}` }))}
        atalhos={[{ href: "/crm", label: "Abrir o CRM" }, { href: "/conversas", label: "Ver conversas" }]}
      />
      <AssistenteOportunidade contatos={contatos ?? []} tipos={tipos} />
      <section className="card mb-4 px-5 py-4">
        <p className="text-[14px] font-bold">O resultado que isso pode gerar</p>
        <p className="mt-1 text-[13px] leading-snug text-ink-soft">
          Se você chamar <b>20 clientes</b> por semana, <b>4</b> aceitarem a sugestão e cada um gastar <b>R$ 180</b> a mais, são cerca de <b>R$ 2.880 por mês</b>. É um exemplo para entender a conta: o seu resultado depende da base e da oferta.
        </p>
      </section>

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

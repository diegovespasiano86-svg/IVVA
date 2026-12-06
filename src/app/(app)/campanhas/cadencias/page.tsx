import Link from "next/link";
import { redirect } from "next/navigation";
import { ListOrdered } from "lucide-react";
import Guia from "@/components/guia";
import PageHeader from "@/components/page-header";
import KpiCard from "@/components/kpi-card";
import SubAbas, { ABAS_AUTOMACOES } from "@/components/sub-abas";
import { sessaoDono } from "@/lib/dono";
import { carregarTipoNegocio, type TipoNegocio } from "@/lib/tipo-negocio";
import { formatarDataCurta } from "@/lib/crm-tarefas";
import EditorCadencia from "./editor";
import { pararInscricao, type Passo } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sequências" };

const modelo = (tipo: TipoNegocio): Passo[] => [
  { dia: 0, texto: "Oi, {nome}! Aqui está a informação que você pediu. Ficou alguma dúvida?" },
  { dia: 3, texto: tipo === "servicos" ? "Oi, {nome}! Tenho horários nesta semana. Quer que eu reserve um para você?" : "Oi, {nome}! Posso separar o seu pedido para esta semana?" },
  { dia: 7, texto: "Oi, {nome}! Vou encerrar por aqui para não incomodar. Quando precisar, é só chamar." },
];

export default async function CadenciasPage(props: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await props.searchParams;
  const s = await sessaoDono();
  if (!s) redirect("/campanhas");
  const [{ data: cadencias }, { data: inscritos }, { data: contatos }, { data: fora, count: totalFora }, { tipo }] = await Promise.all([
    s.supabase.from("cadencias").select("id, nome, passos").order("created_at"),
    s.supabase.from("cadencia_inscritos").select("id, cadencia_id, inicio, status, contact_id, contacts(nome), cadencias(nome)").order("created_at", { ascending: false }).limit(200),
    s.supabase.from("contacts").select("id, nome").order("nome").limit(2000),
    s.supabase.from("contacts").select("id, nome, telefone", { count: "exact" }).eq("aceita_mensagem_automatica", false).order("nome").limit(30),
    carregarTipoNegocio(s.supabase),
  ]);
  const nova = c === "nova" || !(cadencias ?? []).length;
  const atual = nova ? null : (cadencias ?? []).find((x) => x.id === c) ?? cadencias![0];
  const ativos = (inscritos ?? []).filter((i) => i.status === "ativa");
  const responderam = (inscritos ?? []).filter((i) => i.status === "respondeu").length;

  return (
    <div>
      <PageHeader icon={ListOrdered} title="Sequências" subtitle="Uma sequência de contatos, em dias diferentes, para quem ainda não respondeu." />
      <SubAbas rotulo="Áreas das automações" abas={ABAS_AUTOMACOES} ativa="/campanhas/cadencias" />
      <Guia
        id="cadencias"
        titulo="O que é uma cadência e para que serve"
        texto="É o acompanhamento que quase todo mundo esquece de fazer. Você escreve poucas mensagens, escolhe os dias e a ivva cria uma tarefa para cada uma. Nesta fase quem envia é a equipe: nada sai sozinho."
        passos={[
          { titulo: "Para que serve", texto: tipo === "servicos" ? "Retomar um orçamento ou lembrar do retorno." : "Apresentar a tabela, retomar um orçamento ou lembrar da reposição." },
          { titulo: "O que você ganha", texto: "Menos venda perdida por falta de retorno, sem depender da memória." },
          { titulo: "Cuidado", texto: "Só para quem aceita receber. Mensagem demais faz o número ser denunciado." },
        ]}
        atalhos={[{ href: "/calendario/tarefas", label: "Ver tarefas" }, { href: "/campanhas", label: "Ver disparos" }]}
      />

      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {(cadencias ?? []).map((x) => (
          <Link key={x.id} href={`/campanhas/cadencias?c=${x.id}`} className={`btn btn-sm whitespace-nowrap ${atual?.id === x.id ? "btn-primary" : "btn-secondary"}`}>{x.nome}</Link>
        ))}
        <Link href="/campanhas/cadencias?c=nova" className={`btn btn-sm whitespace-nowrap ${nova ? "btn-primary" : "btn-secondary"}`}>＋ Nova cadência</Link>
      </div>
      <EditorCadencia
        key={atual ? `${atual.id}-${JSON.stringify(atual.passos)}` : "nova"}
        id={atual?.id ?? null}
        nomeInicial={atual?.nome ?? "Retomar quem pediu preço"}
        passosIniciais={atual ? (atual.passos as Passo[]) : modelo(tipo)}
        contatos={contatos ?? []}
        negocio={s.negocio}
      />

      <div className="mt-3.5 grid gap-3.5 sm:grid-cols-3">
        <KpiCard label="Em cadência agora" numero={ativos.length} href="#inscritos" acao="Ver quem são" />
        <KpiCard label="Responderam" numero={responderam} hint={(inscritos ?? []).length ? `de ${(inscritos ?? []).length} incluídos` : "Ninguém incluído ainda"} href="/conversas" acao="Abrir conversas" />
        <KpiCard label="Não recebem mais" numero={totalFora ?? 0} hint="Pediram para sair" href="#saida" acao="Conferir lista" />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <section id="inscritos" className="card scroll-mt-20 px-5 py-4">
          <p className="mb-2 text-[14px] font-bold">Quem está em cadência</p>
          {ativos.length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Ninguém no momento.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {ativos.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border px-4 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/clientes/${i.contact_id}`} className="text-[13.5px] font-semibold text-purple">{(i.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente"}</Link>
                    <p className="text-[12px] text-ink-soft">{(i.cadencias as unknown as { nome: string } | null)?.nome} · desde {formatarDataCurta(i.inicio)}</p>
                  </div>
                  <form action={pararInscricao} className="flex gap-2">
                    <input type="hidden" name="id" value={i.id} />
                    <button name="status" value="respondeu" className="btn btn-primary btn-sm">Respondeu</button>
                    <button name="status" value="encerrada" className="btn btn-ghost btn-sm">Tirar</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section id="saida" className="card scroll-mt-20 px-5 py-4">
          <p className="text-[14px] font-bold">🚫 Quem não recebe mais</p>
          <p className="mb-2 text-[12px] text-ink-faint">Respeitar essa lista protege o seu número. Só volte a enviar se a pessoa autorizar.</p>
          {(fora ?? []).length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Lista vazia.</p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-[13px]">
              {(fora ?? []).map((p) => (
                <li key={p.id}><Link href={`/clientes/${p.id}`} className="font-semibold text-purple">{p.nome}</Link> <span className="text-ink-faint">{p.telefone}</span></li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="card mt-3.5 px-5 py-3 text-[12.5px] text-ink-soft"><b>Envio automático, botões de resposta e regras de horário:</b> em breve. Dependem de modelos de mensagem aprovados pela Meta, que são cobrados por envio.</p>
    </div>
  );
}

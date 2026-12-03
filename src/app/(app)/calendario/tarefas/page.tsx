import Link from "next/link";
import { Check, ClipboardCheck, Trash2 } from "lucide-react";
import Guia from "@/components/guia";
import PageHeader from "@/components/page-header";
import KpiCard from "@/components/kpi-card";
import { createClient } from "@/lib/supabase/server";
import { formatarDataCurta, hojeSP } from "@/lib/crm-tarefas";
import { apagarAviso, concluirTarefa, criarAviso, entendiAviso, novaTarefa } from "./actions";

export const dynamic = "force-dynamic";

export default async function AvisosTarefasPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role").eq("id", user?.id ?? "").maybeSingle();
  const dono = perfil?.role === "dono";

  const [{ data: avisos }, { data: oks }, { data: tarefas }, { data: contatos }, { count: pessoas }] = await Promise.all([
    supabase.from("equipe_avisos").select("id, autor, autor_nome, texto, created_at").order("created_at", { ascending: false }).limit(30),
    supabase.from("equipe_avisos_ok").select("aviso_id, user_id, nome").limit(1000),
    supabase.from("crm_tarefas").select("id, titulo, data, tipo, contact_id, contacts(nome)").eq("status", "pendente").order("data").limit(100),
    supabase.from("contacts").select("id, nome").order("nome").limit(2000),
    supabase.from("users").select("id", { count: "exact", head: true }),
  ]);

  const hoje = hojeSP();
  const lidos = new Set((oks ?? []).filter((o) => o.user_id === user?.id).map((o) => o.aviso_id));
  const esperando = (avisos ?? []).filter((a) => a.autor !== user?.id && !lidos.has(a.id)).length;
  const atrasadas = (tarefas ?? []).filter((t) => t.data < hoje).length;

  return (
    <div>
      <PageHeader icon={ClipboardCheck} title="Avisos e tarefas" subtitle="O mural e os afazeres da equipe. O cliente nunca vê." />
      <Guia
        id="avisos"
        titulo="Para que serve e o que acontece"
        texto="Recados que todos precisam ler e tarefas com prazo, no mesmo sistema do atendimento."
        passos={[
          { titulo: "Aviso", texto: "Um recado para a equipe. Cada pessoa toca em Entendi e você vê quem confirmou." },
          { titulo: "Tarefa", texto: "Algo ligado a um cliente, com data. Aparece no aviso do dia e no ivva Hoje." },
          { titulo: "Vantagem", texto: "Nada se perde em grupo de conversa e você sabe o que está atrasado." },
        ]}
      />

      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3">
        <KpiCard label="Avisos esperando você" numero={esperando} href="#avisos" acao="Ler" accent={esperando > 0} />
        <KpiCard label="Tarefas pendentes" numero={(tarefas ?? []).length} href="#tarefas" acao="Ver tarefas" hint={atrasadas ? `${atrasadas} atrasada${atrasadas === 1 ? "" : "s"}` : undefined} />
        <KpiCard label="Pessoas com acesso" numero={pessoas ?? 1} href={dono ? "/equipe" : undefined} acao="Gerenciar" />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <section id="avisos" className="card scroll-mt-20 px-5 py-4">
          <h2 className="mb-2 text-[14px] font-bold">Avisos</h2>
          <form action={criarAviso} className="mb-3 flex flex-wrap gap-2">
            <input name="texto" required maxLength={600} className="input min-w-0 flex-1" placeholder="Ex.: sábado fechamos às 13h" aria-label="Novo aviso" />
            <button className="btn btn-primary btn-sm">Publicar aviso</button>
          </form>
          {(avisos ?? []).length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Nenhum aviso ainda.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {(avisos ?? []).map((a) => {
                const confirmaram = (oks ?? []).filter((o) => o.aviso_id === a.id).map((o) => o.nome).filter(Boolean);
                const meu = a.autor === user?.id;
                return (
                  <li key={a.id} className="rounded-[10px] border border-border px-4 py-3">
                    <p className="text-[13.5px] font-semibold">{a.texto}</p>
                    <p className="mt-1 text-[12px] text-ink-soft">
                      {a.autor_nome ?? "Equipe"} · {new Date(a.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {confirmaram.length ? `entenderam: ${confirmaram.join(", ")}` : "ninguém confirmou ainda"}
                    </p>
                    <div className="mt-2 flex gap-2">
                      {!meu && !lidos.has(a.id) && (
                        <form action={entendiAviso}>
                          <input type="hidden" name="id" value={a.id} />
                          <button className="btn btn-primary btn-sm"><Check size={13} /> Entendi</button>
                        </form>
                      )}
                      {(meu || dono) && (
                        <form action={apagarAviso}>
                          <input type="hidden" name="id" value={a.id} />
                          <button className="btn btn-ghost btn-sm" aria-label="Apagar aviso"><Trash2 size={13} /> Apagar</button>
                        </form>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section id="tarefas" className="card scroll-mt-20 px-5 py-4">
          <h2 className="mb-2 text-[14px] font-bold">Tarefas e lembretes</h2>
          <form action={novaTarefa} className="mb-3 grid gap-2 sm:grid-cols-2">
            <select name="contact_id" required className="select" aria-label="Cliente">
              <option value="">Cliente…</option>
              {(contatos ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
            <select name="tipo" className="select" aria-label="Tipo">
              <option value="tarefa">Tarefa</option>
              <option value="lembrete">Lembrete</option>
            </select>
            <input name="titulo" required maxLength={200} className="input" placeholder="O que fazer" aria-label="O que fazer" />
            <input name="data" type="date" required defaultValue={hoje} className="input" aria-label="Data" />
            <button className="btn btn-primary btn-sm sm:col-span-2">Criar tarefa</button>
          </form>
          {(tarefas ?? []).length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Nada pendente.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {(tarefas ?? []).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 rounded-[10px] border border-border px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold">{t.titulo}</p>
                    <p className="text-[12px] text-ink-soft">
                      <Link href={`/clientes/${t.contact_id}`} className="font-semibold text-purple">{(t.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente"}</Link>
                      {" · "}
                      <span className={t.data < hoje ? "font-bold text-coral" : ""}>{t.data === hoje ? "hoje" : formatarDataCurta(t.data)}</span>
                    </p>
                  </div>
                  <form action={concluirTarefa}>
                    <input type="hidden" name="id" value={t.id} />
                    <button className="btn btn-secondary btn-sm"><Check size={13} /> Concluir</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

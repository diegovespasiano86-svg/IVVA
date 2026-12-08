import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ListChecks, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/page-header";
import { formatarTelefone } from "@/lib/clientes";
import { carregarBase } from "@/lib/clientes-dados";
import { carregarMarcadores } from "@/lib/marcadores";
import { pode } from "@/lib/permissoes";
import { alternarLista } from "../../segmentacao-actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOSTRAR = 200;

async function mudar(fd: FormData) {
  "use server";
  await alternarLista(String(fd.get("contact_id")), String(fd.get("list_id")), fd.get("ativo") === "1");
}

export default async function ListaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const q = ((await searchParams).q ?? "").trim().toLowerCase().slice(0, 80);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes").eq("id", user?.id ?? "").maybeSingle();
  if (!pode(perfil, "clientes", "ver")) notFound();

  const [{ data: lista }, base, marcadores] = await Promise.all([
    supabase.from("contact_lists").select("id, nome, descricao").eq("id", id).maybeSingle(),
    carregarBase(supabase),
    carregarMarcadores(supabase),
  ]);
  if (!lista) notFound();

  const porNome = [...base].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const dentro = porNome.filter((c) => marcadores.de(c.id).listaIds.includes(id));
  const digitos = q.replace(/\D/g, "");
  const fora = porNome.filter(
    (c) => !marcadores.de(c.id).listaIds.includes(id) && (!q || c.nome.toLowerCase().includes(q) || (digitos.length >= 3 && c.telefone.replace(/\D/g, "").includes(digitos))),
  );

  const linha = (c: (typeof base)[number], adicionar: boolean) => (
    <li key={c.id} className="flex items-center justify-between gap-3 border-b border-border px-5 py-3 last:border-0">
      <Link href={`/clientes/${c.id}`} className="min-w-0 hover:text-purple">
        <span className="block truncate text-[13.5px] font-bold">{c.nome}</span>
        <span className="block truncate text-[12px] text-ink-soft">{formatarTelefone(c.telefone)}</span>
      </Link>
      <form action={mudar}>
        <input type="hidden" name="list_id" value={id} />
        <input type="hidden" name="contact_id" value={c.id} />
        <input type="hidden" name="ativo" value={adicionar ? "1" : "0"} />
        <button type="submit" className={`btn btn-sm ${adicionar ? "btn-primary" : "btn-secondary"}`}>{adicionar ? "Adicionar" : "Tirar"}</button>
      </form>
    </li>
  );

  return (
    <div>
      <Link href="/clientes/listas" className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-soft hover:text-ink">
        <ArrowLeft size={15} /> Listas
      </Link>
      <PageHeader icon={ListChecks} title={lista.nome} subtitle={lista.descricao ?? `${dentro.length} ${dentro.length === 1 ? "cliente" : "clientes"} nesta lista.`} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <h2 className="border-b border-border px-5 py-4 text-[14px] font-extrabold">Quem está na lista ({dentro.length})</h2>
          {dentro.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-ink-soft">Ninguém ainda. Adicione em &ldquo;Adicionar clientes&rdquo;.</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto">{dentro.map((c) => linha(c, false))}</ul>
          )}
        </section>

        <section className="card overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="mb-2 text-[14px] font-extrabold">Adicionar clientes</h2>
            <form action={`/clientes/listas/${id}`} className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" />
                <input name="q" defaultValue={q} placeholder="Buscar por nome ou telefone" aria-label="Buscar clientes" className="input !pl-10" />
              </div>
              <button type="submit" className="btn btn-secondary btn-md">Buscar</button>
            </form>
          </div>
          {fora.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-ink-soft">{q ? "Nenhum cliente encontrado fora da lista." : "Todos os clientes já estão nesta lista."}</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto">{fora.slice(0, MOSTRAR).map((c) => linha(c, true))}</ul>
          )}
          {fora.length > MOSTRAR && <p className="border-t border-border px-5 py-3 text-[12px] text-ink-soft">Mostrando {MOSTRAR} de {fora.length}. Use a busca para achar os outros.</p>}
        </section>
      </div>
    </div>
  );
}

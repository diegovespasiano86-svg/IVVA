import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatarTelefone } from "@/lib/clientes";
import type { ClienteResumo } from "@/lib/clientes-dados";
import { PorPalavra, Rodizio } from "./organizacao";

/** Mesmo número escrito de jeitos diferentes: sem o 55 e sem o nono dígito. */
function chaveTelefone(t: string) {
  let d = t.replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
  return d.length >= 10 ? d : "";
}

export default async function OrganizacaoCard({ base, etiquetas }: { base: ClienteResumo[]; etiquetas: { id: string; nome: string }[] }) {
  const supabase = await createClient();
  const [{ count: pessoas }, { count: semResponsavel }] = await Promise.all([
    supabase.from("professionals").select("id", { count: "exact", head: true }),
    supabase.from("contacts").select("id", { count: "exact", head: true }).is("professional_id", null),
  ]);
  const grupos = new Map<string, ClienteResumo[]>();
  for (const c of base) {
    const k = chaveTelefone(c.telefone ?? "");
    if (k) grupos.set(k, [...(grupos.get(k) ?? []), c]);
  }
  const duplicados = [...grupos.values()].filter((g) => g.length > 1);

  return (
    <section className="card mt-4 flex flex-col divide-y divide-border px-5 py-2">
      <h2 className="py-2.5 text-[15px] font-extrabold">Organização automática</h2>
      <div className="py-3">
        <p className="text-[13px]">
          <b>{duplicados.length ? `${duplicados.length} possível(is) duplicado(s)` : "Nenhum duplicado"}</b>
          <span className="block text-[12px] text-ink-soft">Cadastros com o mesmo telefone. Abra os dois e confira. Juntar em um toque: em breve.</span>
        </p>
        {duplicados.slice(0, 8).map((g) => (
          <p key={g[0].id} className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="text-ink-faint">{formatarTelefone(g[0].telefone)}</span>
            {g.map((c) => <Link key={c.id} href={`/clientes/${c.id}`} className="rounded-full bg-surface-soft px-2.5 py-0.5 font-bold text-purple">{c.nome}</Link>)}
          </p>
        ))}
      </div>
      <div className="py-3"><Rodizio semResponsavel={semResponsavel ?? 0} pessoas={pessoas ?? 0} /></div>
      <div className="py-3"><PorPalavra etiquetas={etiquetas} /></div>
      <p className="py-3 text-[13px]">
        <b>Completar empresa pelo CNPJ</b> <span className="rounded-full bg-[#fdf0dc] px-2 py-0.5 text-[11px] font-bold text-[#7a4a00]">em breve</span>
      </p>
    </section>
  );
}

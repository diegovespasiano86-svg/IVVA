import type { createClient } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof createClient>>;

export type Etiqueta = { id: string; nome: string; cor: string };
export type Lista = { id: string; nome: string };
export type Catalogo = { etiquetas: Etiqueta[]; listas: Lista[] };
export type Marcas = { etiquetaIds: string[]; listaIds: string[] };

export type Marcadores = Catalogo & { de: (contactId: string) => Marcas };

const PAGINA = 1000;

/** Lê todas as ligações em blocos (o banco devolve no máximo 1.000 linhas por vez). */
async function ligacoes(supabase: Sb, tabela: "contact_labels" | "contact_list_members", coluna: "label_id" | "list_id", contactId?: string) {
  const saida = new Map<string, string[]>();
  for (let de = 0; de < 50000; de += PAGINA) {
    let consulta = supabase.from(tabela).select(`contact_id, ${coluna}`).order("contact_id").order(coluna);
    if (contactId) consulta = consulta.eq("contact_id", contactId);
    const { data } = await consulta.range(de, de + PAGINA - 1);
    for (const l of (data ?? []) as unknown as Record<string, string>[]) {
      saida.set(l.contact_id, [...(saida.get(l.contact_id) ?? []), l[coluna]]);
    }
    if ((data?.length ?? 0) < PAGINA) break;
  }
  return saida;
}

/** Etiquetas e listas do negócio e quem está em cada uma. Com `contactId`, só as daquele cliente. */
export async function carregarMarcadores(supabase: Sb, contactId?: string): Promise<Marcadores> {
  const [{ data: etiquetas }, { data: listas }, porEtiqueta, porLista] = await Promise.all([
    supabase.from("labels").select("id, nome, cor").order("nome"),
    supabase.from("contact_lists").select("id, nome").order("nome"),
    ligacoes(supabase, "contact_labels", "label_id", contactId),
    ligacoes(supabase, "contact_list_members", "list_id", contactId),
  ]);
  return {
    etiquetas: (etiquetas ?? []) as Etiqueta[],
    listas: (listas ?? []) as Lista[],
    de: (id) => ({ etiquetaIds: porEtiqueta.get(id) ?? [], listaIds: porLista.get(id) ?? [] }),
  };
}

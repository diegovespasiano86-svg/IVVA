import { redirect } from "next/navigation";
import AbasRobo from "@/components/abas-robo";
import { createClient } from "@/lib/supabase/server";
import { lerRegras, urlDaMidia, type TipoMidia } from "@/lib/midias";
import ProdutoForm from "@/components/produto-form";
import { temRecurso } from "@/lib/planos";
import { carregarTermos } from "@/lib/termos-servidor";
import PainelMidias, { type Arquivo, type Item } from "./painel";
import { pode } from "@/lib/permissoes";

export default async function MidiasPage(props: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await props.searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes, tenant_id, tenants(plano)").eq("id", user?.id ?? "").maybeSingle();
  if (!perfil || !pode(perfil, "robo", "ver")) redirect("/dashboard");

  const [{ data: produtos }, { data: midias, error }, { data: config }] = await Promise.all([
    supabase.from("products").select("id, nome, categoria, preco").neq("tipo", "insumo").eq("ativo", true).order("nome"),
    supabase.from("midias").select("id, tipo, path, legenda, tamanho, product_id").order("created_at"),
    supabase.from("midia_config").select("regras").maybeSingle(),
  ]);

  const termos = await carregarTermos(supabase);
  const estoqueLiberado = temRecurso((perfil.tenants as unknown as { plano: string } | null)?.plano, "estoque");

  const arquivos: Arquivo[] = (midias ?? []).map((m) => ({
    id: m.id as string,
    tipo: m.tipo as TipoMidia,
    path: m.path as string,
    legenda: (m.legenda as string | null) ?? "",
    tamanho: Number(m.tamanho),
    itemId: (m.product_id as string | null) ?? null,
    url: urlDaMidia(process.env.NEXT_PUBLIC_SUPABASE_URL!, m.path as string),
  }));
  const itens: Item[] = (produtos ?? []).map((p) => ({ id: p.id as string, nome: p.nome as string, categoria: p.categoria as string | null, preco: Number(p.preco) }));

  return (
    <div>
      <AbasRobo ativa="/midias" />
      {error ? (
        <p role="alert" className="card px-4 py-4 text-[13px] font-semibold text-coral">Não consegui carregar as fotos e vídeos agora. Atualize a página em instantes.</p>
      ) : (
        <PainelMidias tenantId={perfil.tenant_id as string} itens={itens} arquivos={arquivos} itemInicial={item ?? null} regrasIniciais={lerRegras(config?.regras)} novoProduto={<ProdutoForm tenantId={perfil.tenant_id as string} estoqueLiberado={estoqueLiberado} termos={termos} />} />
      )}
    </div>
  );
}

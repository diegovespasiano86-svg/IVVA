import Link from "next/link";
import { redirect } from "next/navigation";
import { Images } from "lucide-react";
import PageHeader from "@/components/page-header";
import { createClient } from "@/lib/supabase/server";
import { urlDaMidia, type TipoMidia } from "@/lib/midias";
import PainelMidias, { type Arquivo, type Item } from "./painel";

export default async function MidiasPage(props: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await props.searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, tenant_id").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");

  const [{ data: produtos }, { data: midias, error }] = await Promise.all([
    supabase.from("products").select("id, nome, categoria").neq("tipo", "insumo").eq("ativo", true).order("nome"),
    supabase.from("midias").select("id, tipo, path, legenda, tamanho, product_id").order("created_at"),
  ]);

  const arquivos: Arquivo[] = (midias ?? []).map((m) => ({
    id: m.id as string,
    tipo: m.tipo as TipoMidia,
    path: m.path as string,
    legenda: (m.legenda as string | null) ?? "",
    tamanho: Number(m.tamanho),
    itemId: (m.product_id as string | null) ?? null,
    url: urlDaMidia(process.env.NEXT_PUBLIC_SUPABASE_URL!, m.path as string),
  }));

  return (
    <div>
      <PageHeader
        icon={Images}
        title="Fotos e vídeos"
        subtitle="O que você colocar aqui, o robô envia no WhatsApp quando o cliente perguntar do produto ou quiser conhecer a empresa."
        actions={<Link href="/robo/simulador" className="btn btn-secondary btn-md">Testar no simulador</Link>}
      />
      {error ? (
        <p role="alert" className="card px-4 py-4 text-[13px] font-semibold text-coral">Não consegui carregar as fotos e vídeos agora. Atualize a página em instantes.</p>
      ) : (
        <PainelMidias tenantId={perfil.tenant_id as string} itens={(produtos ?? []) as Item[]} arquivos={arquivos} itemInicial={item ?? null} />
      )}
    </div>
  );
}

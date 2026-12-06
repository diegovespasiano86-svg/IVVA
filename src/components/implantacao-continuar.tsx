import { createClient } from "@/lib/supabase/server";
import { carregarImplantacao } from "@/lib/implantacao";
import { linkBloco } from "@/lib/implantacao-link";
import ImplantacaoPilula from "./implantacao-pilula";

/** Pílula "Continuar" da implantação, em qualquer tela, até chegar a 100%. Substitui o antigo "Próximo passo". */
export default async function ImplantacaoContinuar() {
  let dados: { pct: number; titulo: string; href: string } | null = null;
  try {
    const imp = await carregarImplantacao(await createClient());
    if (imp.atual) dados = { pct: imp.pct, titulo: imp.atual.titulo, href: linkBloco(imp.atual.k) };
  } catch (e) {
    console.error("[implantação] pílula", e instanceof Error ? e.message : e);
  }
  // sem etapa pendente = 100%: avisa o topo para tirar o "aprendendo"
  return <ImplantacaoPilula {...(dados ?? { pct: 100, titulo: "", href: "/dashboard/boas-vindas" })} />;
}

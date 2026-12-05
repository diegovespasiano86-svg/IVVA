import { createClient } from "@/lib/supabase/server";
import { temRecurso } from "@/lib/planos";
import { lerVendas, type QuemFecha } from "@/lib/vendas";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import VendasForm from "./vendas-form";

/** O formulário de Vendas e pedidos com o que já está salvo. Usado na tela do robô e na implantação. */
export default async function VendasConteudo() {
  const supabase = await createClient();
  const [{ data: s }, { data: asaas }, { data: negocio }, tipoInfo] = await Promise.all([
    supabase.from("bot_settings").select("vendas_config, venda_modo, updated_at").maybeSingle(),
    supabase.rpc("asaas_conta_estado"),
    supabase.from("tenants").select("plano, pix_chave").maybeSingle(),
    carregarTipoNegocio(supabase),
  ]);

  return (
    <VendasForm
      key={s?.updated_at ?? "novo"}
      salvo={lerVendas(s?.vendas_config)}
      jaConfigurado={Boolean(s?.vendas_config)}
      quemFechaSalvo={(s?.venda_modo as QuemFecha | undefined) ?? "ok"}
      asaasConectado={Boolean((asaas as { conectada?: boolean } | null)?.conectada)}
      planoPermiteOnline={temRecurso(negocio?.plano, "sinal_antecipado")}
      temPix={Boolean(negocio?.pix_chave)}
      tipo={tipoInfo.escolhido ? tipoInfo.tipo : null}
    />
  );
}

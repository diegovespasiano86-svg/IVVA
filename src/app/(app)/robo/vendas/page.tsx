import AbasRobo from "@/components/abas-robo";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { temRecurso } from "@/lib/planos";
import { lerVendas, type QuemFecha } from "@/lib/vendas";
import VendasForm from "./vendas-form";

export default async function VendasEPedidosPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes").eq("id", user?.id ?? "").maybeSingle();

  if (!pode(perfil, "robo", "ver")) {
    return <div className="card px-6 py-14 text-center text-[13px] text-ink-faint">Só o dono do negócio configura o robô.</div>;
  }

  const [{ data: s }, { data: asaas }, { data: negocio }] = await Promise.all([
    supabase.from("bot_settings").select("vendas_config, venda_modo, updated_at").maybeSingle(),
    supabase.rpc("asaas_conta_estado"),
    supabase.from("tenants").select("plano, pix_chave").maybeSingle(),
  ]);

  return (
    <div>
      <AbasRobo ativa="/robo/vendas" />
      <VendasForm
        key={s?.updated_at ?? "novo"}
        salvo={lerVendas(s?.vendas_config)}
        jaConfigurado={Boolean(s?.vendas_config)}
        quemFechaSalvo={(s?.venda_modo as QuemFecha | undefined) ?? "ok"}
        asaasConectado={Boolean((asaas as { conectada?: boolean } | null)?.conectada)}
        planoPermiteOnline={temRecurso(negocio?.plano, "sinal_antecipado")}
        temPix={Boolean(negocio?.pix_chave)}
      />
    </div>
  );
}

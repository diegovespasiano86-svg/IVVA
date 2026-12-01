// Vigia dos pedidos (roda no cron de 5 minutos): avisa o dono quando ninguém aprova a tempo e o cliente quando o preparo atrasa.
import type { SupabaseClient } from "@supabase/supabase-js";
import { avisarCliente } from "@/lib/pedidos-envio";
import { avisarEquipe } from "@/lib/push";
import { lerVendas } from "@/lib/vendas";

type Parado = {
  id: string;
  tenant_id: string;
  numero: number;
  status: string;
  minutos: number;
  minutos_preparo: number | null;
  prazo_min: number | null;
  escalado: boolean;
  atraso_avisado: boolean;
  config: unknown;
};

export async function vigiarPedidos(supabase: SupabaseClient, secret: string) {
  const resumo = { escalados: 0, atrasos: 0 };
  const { data, error } = await supabase.rpc("pedidos_parados", { p_secret: secret });
  if (error) {
    console.error("[vigia pedidos] erro ao listar", error.message);
    return resumo;
  }
  for (const p of (data ?? []) as Parado[]) {
    try {
      const cfg = lerVendas(p.config);
      if (p.status === "novo" && cfg.escalonar && !p.escalado && p.minutos >= cfg.escalonar_min) {
        await avisarEquipe(p.tenant_id, {
          titulo: `Pedido #${p.numero} esperando há ${p.minutos} min`,
          corpo: "Ninguém aprovou ainda. Abra a fila de pedidos.",
          tag: `pedido-${p.id}`,
        });
        if (cfg.escalonar_avisa_cliente) await avisarCliente(p.id, "confirmando");
        await supabase.rpc("pedido_marcar", { p_secret: secret, p_pedido: p.id, p_campo: "escalado" });
        resumo.escalados++;
      }
      if (p.status === "em_preparo" && cfg.atraso_aviso && !p.atraso_avisado && p.minutos_preparo != null) {
        const prazo = (p.prazo_min ?? cfg.tempo_preparo_min) + cfg.atraso_tolerancia_min;
        if (p.minutos_preparo > prazo) {
          await avisarCliente(p.id, "atraso");
          await supabase.rpc("pedido_marcar", { p_secret: secret, p_pedido: p.id, p_campo: "atraso" });
          resumo.atrasos++;
        }
      }
    } catch (err) {
      console.error("[vigia pedidos] falha no pedido", p.id, err);
    }
  }
  return resumo;
}

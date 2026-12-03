import Guia from "@/components/guia";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import PageHeader from "@/components/page-header";
import EmptyState from "@/components/empty-state";
import { createClient } from "@/lib/supabase/server";
import { lerVendas } from "@/lib/vendas";
import PausaPedidos from "./pausa";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import FilaPedidos, { type PedidoCard } from "./fila";

export const dynamic = "force-dynamic";

export default async function PedidosPage() {
  const supabase = await createClient();
  const desde = new Date(new Date().valueOf() - 36 * 3600 * 1000).toISOString();
  const { tipo: tipoNegocio } = await carregarTipoNegocio(supabase);
  const [{ data: pedidos }, { data: bot }] = await Promise.all([
    supabase
      .from("pedidos")
      .select("id, numero, tipo, itens, descricao, observacao, valor, entrega_tipo, endereco, pagamento, pagamento_status, status, exige_aprovacao, prazo_min, motivo_recusa, reembolso_pendente, assumido_nome, venda_sem_registro, criado_em, atualizado_em, contact_id, conversation_id, contacts(nome, telefone)")
      .or(`status.in.(aguardando_pagamento,novo,aguardando_cliente,em_preparo,pronto),atualizado_em.gte.${desde}`)
      .order("criado_em", { ascending: true })
      .limit(300),
    supabase.from("bot_settings").select("vendas_config").maybeSingle(),
  ]);
  const cfg = lerVendas(bot?.vendas_config);

  return (
    <div>
      <PageHeader
        icon={ClipboardList}
        title="Pedidos e orçamentos"
        subtitle="Tudo o que precisa de uma pessoa, em ordem de urgência."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PausaPedidos pausaAte={cfg.pausa_ate} ligado={cfg.pedidos} />
            <Link href="/robo/vendas" className="btn btn-secondary btn-sm">Configurar</Link>
          </div>
        }
      />
      <Guia
        id="pedidos"
        titulo={"Do WhatsApp até a entrega"}
        texto={tipoNegocio === "servicos" ? "Orçamentos e pedidos de serviço que o robô anotou. A equipe confirma antes de valer." : tipoNegocio === "ambos" ? "Pedidos de produtos e orçamentos de serviços que o robô anotou. A equipe confirma antes de valer." : "Pedidos de produtos e orçamentos que o robô anotou. A equipe confirma antes de valer."}
        passos={[{ titulo: "Chegou", texto: "O pedido ou orçamento entra na fila com alerta." }, { titulo: "Você aceita", texto: "Confirme, ajuste ou recuse." }, { titulo: "Acompanhe", texto: "Em preparo, pronto e entregue." }]}
        atalhos={[{ href: "/conversas", label: "Abrir conversas" }]}
      />
      {(pedidos ?? []).length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ClipboardList}
            title="Nenhum pedido por enquanto"
            text={cfg.pedidos || cfg.orcamento ? "Quando um cliente pedir pelo WhatsApp, ele aparece aqui na hora, com alerta." : "Ligue pedidos ou orçamentos em Meu robô → Vendas e pedidos para o robô começar a receber."}
            action={cfg.pedidos || cfg.orcamento ? undefined : { href: "/robo/vendas", label: "Configurar vendas" }}
          />
        </div>
      ) : null}
      <FilaPedidos pedidos={(pedidos ?? []) as unknown as PedidoCard[]} prazoMin={cfg.prazo_min} tempoPreparo={cfg.tempo_preparo_min} />
    </div>
  );
}

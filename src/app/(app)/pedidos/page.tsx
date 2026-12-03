import Guia from "@/components/guia";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import PageHeader from "@/components/page-header";
import EmptyState from "@/components/empty-state";
import { createClient } from "@/lib/supabase/server";
import { lerVendas } from "@/lib/vendas";
import PausaPedidos from "./pausa";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import { BotaoConfirmar } from "../calendario/agenda-extra-client";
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
  const temServ = tipoNegocio !== "produtos";
  const temProd = tipoNegocio !== "servicos";
  const { data: servicos, count: totalServicos } = temServ
    ? await supabase.from("appointments").select("id, data_hora, servico, confirmado_em, contacts(nome), professionals(nome)", { count: "exact" }).eq("status", "agendado").is("confirmado_em", null).gte("data_hora", new Date().toISOString()).order("data_hora").limit(6)
    : { data: [] as never[], count: 0 };
  const aguardandoAceite = (pedidos ?? []).filter((p) => p.status === "novo" || p.status === "aguardando_pagamento").length;
  const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const blocoServicos = temServ ? (
    <section id="confirmar" className="card mt-4 scroll-mt-20 px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <p className="text-[14px] font-bold">✅ Serviços aguardando confirmação</p>
          <p className="text-[12px] text-ink-faint">Confirmar marca o horário como confirmado e avisa o cliente no WhatsApp (quando ele falou com você nas últimas 24 h).</p>
        </div>
        <Link href="/calendario" className="btn btn-secondary btn-sm">Agenda →</Link>
      </div>
      {(servicos ?? []).length === 0 ? (
        <p className="rounded-[10px] bg-surface-soft px-4 py-5 text-center text-[13px] text-ink-faint">Tudo confirmado.</p>
      ) : (
        <ul>
          {(servicos ?? []).map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 border-b border-border py-2.5 text-[13px] last:border-0">
              <span className="min-w-0"><b>{(a.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente"}</b> · {a.servico ?? "Serviço"}<span className="block text-[12px] text-ink-faint">{fmt(a.data_hora)} · {(a.professionals as unknown as { nome: string } | null)?.nome ?? "—"}</span></span>
              <span className="flex shrink-0 items-start gap-1.5"><BotaoConfirmar id={a.id} /><Link href="/calendario#agenda" className="btn btn-secondary btn-sm">Detalhes</Link></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  ) : null;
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
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        {temProd && (
          <Link href="/pedidos" className="card flex items-center gap-3 border-purple px-4 py-3.5 shadow-[0_0_0_1px_var(--purple)]">
            <span aria-hidden className="text-[26px]">📦</span>
            <span><b className="block text-[14px]">Pedidos de produtos</b><small className="text-[12px] text-ink-soft">{aguardandoAceite} aguardando aceite · entrega ou retirada</small></span>
          </Link>
        )}
        {temServ && (
          <Link href="/calendario" className="card flex items-center gap-3 px-4 py-3.5">
            <span aria-hidden className="text-[26px]">📅</span>
            <span><b className="block text-[14px]">Reservas de serviços</b><small className="text-[12px] text-ink-soft">{totalServicos ?? 0} a confirmar</small></span>
          </Link>
        )}
      </div>
      {tipoNegocio === "servicos" && blocoServicos}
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
      {tipoNegocio !== "servicos" && blocoServicos}
    </div>
  );
}

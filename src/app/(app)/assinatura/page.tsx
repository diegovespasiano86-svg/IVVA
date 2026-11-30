import { CreditCard } from "lucide-react";
import PageHeader from "@/components/page-header";
import ComprarCreditosButton from "@/components/comprar-creditos-button";
import Alert from "@/components/alert";
import { createClient } from "@/lib/supabase/server";
import { sincronizarPlanoTenant } from "@/lib/sincronizar-plano";
import { CONVERSAS_POR_PLANO, PACOTE_AVULSO, RESPOSTAS_POR_CONVERSA_MEDIA, formatarNumero } from "@/lib/planos";
import { estadoDoUso, obterResumoUso, reconciliarCreditos } from "@/lib/uso-ia";
import ApagarConta from "../conta/apagar-conta";
import Pagamento from "./pagamento";

// Fala com a Stripe e o Asaas: damos mais tempo que o padrão da Vercel.
export const maxDuration = 60;

const PLANOS = [
  {
    key: "essencial",
    nome: "Essencial",
    preco: "R$ 297",
    destaque: false,
    beneficios: [
      `${formatarNumero(CONVERSAS_POR_PLANO.essencial)} conversas/mês com a IA`,
      "Chatbot no WhatsApp 24h (1 número)",
      "Agenda + CRM com funil de vendas",
      "1 acesso (o seu)",
      "Dashboard básico",
      "Base de conhecimento pronta pro seu nicho",
    ],
  },
  {
    key: "profissional",
    nome: "Profissional",
    preco: "R$ 447",
    destaque: true,
    beneficios: [
      `${formatarNumero(CONVERSAS_POR_PLANO.profissional)} conversas/mês com a IA`,
      "Tudo do Essencial",
      "Calendários múltiplos + comissão automática",
      "2 acessos, cada um com a sua agenda",
      "Central de SAC + avaliações",
      "Reengajamento e recall automático",
      "Fila de espera inteligente",
      "Controle de estoque",
      "Resposta por áudio",
      "Cliente cancela/remarca pelo chat",
    ],
  },
  {
    key: "completo",
    nome: "Completo",
    preco: "R$ 597",
    destaque: false,
    beneficios: [
      `${formatarNumero(CONVERSAS_POR_PLANO.completo)} conversas/mês com a IA`,
      "Tudo do Profissional",
      "Até 5 acessos, com agendas separadas e controle de administrador ou usuário",
      "Admin do negócio pelo WhatsApp",
      "Sinal antecipado (anti no-show)",
      "Recibo automático por WhatsApp",
      "Suporte prioritário pelo WhatsApp",
    ],
  },
] as const;

/** Tudo da assinatura num lugar só: plano e pagamento, conversas e créditos, planos, dados da conta. */
export default async function AssinaturaPage(props: { searchParams: Promise<{ erro?: string; ok?: string; bloqueado?: string; creditos?: string }> }) {
  const { erro, ok, bloqueado, creditos } = await props.searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, tenants(nome, plano)")
    .eq("id", user?.id ?? "")
    .maybeSingle();

  if (perfil?.role !== "dono") {
    return (
      <div className="card px-5 py-6 text-[13.5px] text-ink-soft">
        {bloqueado === "1" ? "O acesso do negócio está pausado. Fale com o administrador para regularizar a assinatura." : "Só o dono do negócio pode gerenciar a assinatura."}
      </div>
    );
  }

  const tenant = perfil.tenants as unknown as { nome: string; plano: string } | null;

  // Quem trocou de plano no portal volta para cá: atualiza o plano gravado.
  const { data: assinatura } = await supabase.from("subscriptions").select("stripe_customer_id").eq("tenant_id", perfil.tenant_id).maybeSingle();
  const novoPlano = await sincronizarPlanoTenant(supabase, perfil.tenant_id, assinatura?.stripe_customer_id ?? null);
  if (novoPlano && tenant) tenant.plano = novoPlano;

  // Voltou do pagamento de créditos: confere na Stripe e credita antes de ler o saldo.
  const creditadas = creditos === "ok" ? await reconciliarCreditos(supabase) : 0;
  const resumoUso = await obterResumoUso(supabase);
  const estadoUso = resumoUso ? estadoDoUso(resumoUso) : null;
  const { data: chamados } = await supabase.from("help_requests").select("id, assunto, status, created_at").order("created_at", { ascending: false }).limit(5);

  return (
    <div className="mx-auto max-w-[860px]">
      {bloqueado === "1" && (
        <div className="mb-4 rounded-[12px] border border-coral bg-coral/10 px-4 py-3.5 text-[13px] font-semibold text-coral">
          ⚠️ Não confirmamos o pagamento e o acesso está pausado. Atualize a forma de pagamento abaixo.
        </div>
      )}
      <PageHeader icon={CreditCard} title="Minha assinatura" subtitle="Plano, pagamento, conversas e créditos" />

      {creditos === "ok" && (
        <Alert tone="info">
          {creditadas > 0
            ? `Pagamento confirmado! Adicionamos ${formatarNumero(creditadas)} conversas ao seu saldo. A IA já está atendendo.`
            : "Recebemos o seu retorno do pagamento. Se o saldo ainda não aparecer, atualize a página em alguns instantes: a confirmação pode levar um minuto."}
        </Alert>
      )}
      {creditos === "cancelado" && <Alert tone="warn">Pagamento cancelado. Nada foi cobrado.</Alert>}

      <Pagamento erro={erro} ok={ok} />

      {resumoUso && (
        <div className="card mb-4 px-5 py-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[14px] font-bold">Conversas com a IA neste mês</p>
              <p className="text-[12.5px] text-ink-soft">
                Cada conversa reúne todas as respostas da IA para um mesmo cliente em até 24 horas (em média{" "}
                {RESPOSTAS_POR_CONVERSA_MEDIA} respostas). Renova em{" "}
                {new Date(resumoUso.renova_em).toLocaleDateString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                  day: "2-digit",
                  month: "2-digit",
                })}
                .
              </p>
            </div>
            <ComprarCreditosButton />
          </div>
          <div
            className="h-3 w-full overflow-hidden rounded-full bg-surface-soft"
            role="progressbar"
            aria-valuenow={Math.min(resumoUso.percentual, 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Conversas da IA usadas no mês"
          >
            <div
              className={`h-full rounded-full ${
                estadoUso === "ok" || estadoUso === "aviso80" ? "bg-teal" : estadoUso === "aviso90" ? "bg-amber" : "bg-coral"
              }`}
              style={{ width: `${Math.min(resumoUso.percentual, 100)}%` }}
            />
          </div>
          <p className="mt-2 text-[13px] font-semibold">
            {formatarNumero(resumoUso.usado_plano)} de {formatarNumero(resumoUso.limite)} conversas do plano ({Math.min(resumoUso.percentual, 100)}%)
          </p>
          <p className="mt-1 text-[12.5px] text-ink-soft">
            {resumoUso.saldo_extra > 0
              ? `Créditos avulsos: ${formatarNumero(resumoUso.saldo_extra)} conversas (não expiram). `
              : "Créditos avulsos: nenhum. "}
            Passou do limite? Compre +{PACOTE_AVULSO.conversas} conversas por R${" "}
            {(PACOTE_AVULSO.valorCentavos / 100).toLocaleString("pt-BR")}: elas entram na hora e a IA continua
            atendendo.
          </p>
        </div>
      )}

      <details className="card mb-4 px-5 py-4">
        <summary className="cursor-pointer text-[14px] font-bold">Comparar planos</summary>
        <div className="mt-4">
          <div className="grid gap-4 md:grid-cols-3">
            {PLANOS.map((plano) => {
              const atual = tenant?.plano === plano.key;
              return (
                <div
                  key={plano.key}
                  className={`rounded-[16px] border px-6 py-6 ${
                    plano.destaque
                      ? "border-transparent bg-ink text-white"
                      : atual
                        ? "border-2 border-ink"
                        : "border-border"
                  }`}
                >
                  {atual && (
                    <span
                      className={`text-[10.5px] font-extrabold uppercase tracking-wide ${
                        plano.destaque ? "text-white/70" : "text-ink-faint"
                      }`}
                    >
                      Plano atual
                    </span>
                  )}
                  {!atual && plano.destaque && (
                    <span className="text-[10.5px] font-extrabold uppercase tracking-wide text-white/70">
                      Mais escolhido
                    </span>
                  )}
                  <h3 className="mt-1.5 font-display text-[16.5px] font-bold">
                    {plano.nome}
                  </h3>
                  <p className="mt-2 mb-4">
                    <span className="font-display text-[28px] font-extrabold">
                      {plano.preco}
                    </span>
                    <span
                      className={`text-[13px] font-semibold ${
                        plano.destaque ? "text-white/60" : "text-ink-faint"
                      }`}
                    >
                      /mês
                    </span>
                  </p>
                  <ul className="flex flex-col gap-2">
                    {plano.beneficios.map((b) => (
                      <li
                        key={b}
                        className={`text-[12.5px] ${
                          plano.destaque ? "text-white/85" : "text-ink-soft"
                        }`}
                      >
                        ✓ {b}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-center text-[12px] text-ink-faint">Para trocar de plano, use as opções de pagamento no topo desta tela.</p>
        </div>
      </details>

          {chamados && chamados.length > 0 && (
            <div className="card mt-4 px-5 py-4">
              <p className="mb-3 text-[14px] font-bold">Seus chamados</p>
              <div className="flex flex-col gap-2">
                {chamados.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-[10px] border border-border px-3.5 py-2.5 text-[12.5px]"
                  >
                    <span className="font-semibold">{c.assunto}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                        c.status === "resolvido"
                          ? "bg-teal/10 text-teal"
                          : "bg-coral/10 text-coral"
                      }`}
                    >
                      {c.status === "resolvido" ? "Resolvido" : "Aberto"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
      <div className="card mt-4 px-5 py-4">
          <p className="text-[14px] font-extrabold">A base é sua</p>
          <p className="mt-1 text-[12.5px] text-ink-soft">
            Os clientes, conversas e números do seu negócio pertencem a você. Leve quando quiser, em planilha, sem pedir permissão. Se um dia quiser sair, você também apaga tudo abaixo.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href="/relatorios/exportar?tipo=clientes&periodo=tudo&formato=xlsx" className="btn btn-secondary btn-md">Exportar meus clientes</a>
            <a href="/relatorios" className="btn btn-secondary btn-md">Exportar relatórios</a>
          </div>
      </div>

      {tenant?.nome && (
        <div className="mt-4">
          <ApagarConta tenantNome={tenant.nome} />
        </div>
      )}
    </div>
  );
}

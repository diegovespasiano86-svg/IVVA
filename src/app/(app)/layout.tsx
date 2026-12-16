import FaixaVerComo from "@/components/ver-como/faixa-ver-como";
import { Suspense } from "react";
import TravaLeitura from "@/components/trava-leitura";
import AvisoAtendimento from "@/components/aviso-atendimento";
import AvisoPedidos from "@/components/aviso-pedidos";
import ImplantacaoContinuar from "@/components/implantacao-continuar";
import ImplantacaoVolta from "@/components/implantacao-volta";
import { PLANO_LABEL, type PlanoId } from "@/lib/planos";
import { getFimDoTeste, buscarSessaoPagaPorEmail } from "@/lib/stripe";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AppShell from "@/components/app-shell";
import Alert from "@/components/alert";
import { ListChecks, Clock, TrendingUp } from "lucide-react";
import { resumoTarefasCrm } from "@/lib/crm-tarefas";
import UsoIaAviso from "@/components/uso-ia-aviso";
import AvisoRelatorio from "@/components/aviso-relatorio";
import { relatorioDoNegocio } from "@/lib/relatorios-avisos";
import { obterResumoUso, reconciliarCreditos, type ResumoUso } from "@/lib/uso-ia";
import type { Role } from "@/lib/nav";
import { termosDoNegocio } from "@/lib/termos";
import { logout } from "./actions";
import DiagnosticoObrigatorio from "@/components/diagnostico-obrigatorio";
import { TESTE_GRATIS, dataBr, lerTesteGratis, type TesteGratis } from "@/lib/teste-gratis";
import type { Respostas } from "@/lib/diagnostico";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: perfil } = await supabase
    .from("users")
    .select("nome, role, permissoes, tenant_id, is_platform_admin, somente_leitura, tenants(nome, segmento, termos, plano)")
    .eq("id", user.id)
    .maybeSingle();

  if (!perfil) {
    // Confirmou o e-mail do cadastro sem cartão e entrou pelo login: monta o negócio agora.
    if (user.user_metadata?.entrada === TESTE_GRATIS.origem) redirect("/bem-vindo/gratis");
    // Pagou e confirmou o e-mail, mas entrou direto pelo login: termina o cadastro sozinho, com o pagamento dela.
    let sessaoPaga: string | null = null;
    try {
      sessaoPaga = await buscarSessaoPagaPorEmail(user.email ?? "");
    } catch {}
    if (sessaoPaga) redirect(`/bem-vindo/ativar?session_id=${encodeURIComponent(sessaoPaga)}`);
    return (
      <main className="flex min-h-screen items-center justify-center px-6 text-center">
        <div className="max-w-[420px]">
          <h1 className="font-display text-[19px] font-bold">
            Seu acesso ainda não foi configurado
          </h1>
          <p className="mt-2 text-[13.5px] text-ink-soft">
            Sua conta existe, mas ainda não está vinculada a nenhum negócio
            na ivva. Fale com quem está implantando o sistema para liberar
            seu acesso.
          </p>
          <p className="mt-2 text-[12.5px] text-ink-faint">Conectado como {user.email}</p>
          <form action={logout} className="mt-5">
            <button type="submit" className="btn btn-primary btn-md">
              Sair e entrar com outra conta
            </button>
          </form>
        </div>
      </main>
    );
  }

  const role = perfil.role as Role;
  const tenantNome =
    (perfil.tenants as unknown as { nome: string } | null)?.nome ?? "ivva";
  const tenantTermos = perfil.tenants as unknown as { segmento: string | null; termos: unknown } | null;
  const termos = termosDoNegocio(tenantTermos?.segmento, tenantTermos?.termos);

  // Só o dono pode agir sobre isso (reconectar em /conta, ver chamados) —
  // não vale a pena mostrar/consultar pra profissional, que não tem o que
  // fazer com o aviso.
  // Tudo o que o topo da tela precisa (avisos, sino, créditos, teste grátis) é buscado AO MESMO TEMPO:
  // antes eram ~15 consultas em fila. Cada parte falha sozinha, sem derrubar a tela.
  const tenantId = perfil.tenant_id;
  // Relatório em PDF que a ivva preparou para este negócio (aviso no topo até a pessoa ver).
  const relatorioAviso = relatorioDoNegocio(tenantId);
  const ehDono = role === "dono";
  const seguro = async <T,>(rotulo: string, fn: () => Promise<T>, padrao: T): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      console.error(`[layout] falha ao ler ${rotulo}`, err);
      return padrao;
    }
  };

  type Assinatura = { status: string | null; created_at: string | null; stripe_customer_id: string | null } | null;
  const [
    conta,
    chamadosAbertos,
    sugestoesPendentes,
    botCfg,
    teste,
    resumoUso,
    resumoHumano,
    pedidosParaAprovar,
    tarefasCrm,
    diagnosticoBruto,
    evolucaoBruta,
  ] = await Promise.all([
    ehDono
      ? seguro("whatsapp", async () => (await supabase.from("whatsapp_accounts").select("status, automacoes_pausadas_ate").eq("tenant_id", tenantId).maybeSingle()).data, null)
      : null,
    ehDono
      ? seguro("chamados", async () => (await supabase.from("help_requests").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).neq("status", "resolvido")).count ?? 0, 0)
      : 0,
    ehDono
      ? seguro("sugestões", async () => (await supabase.from("knowledge_base_sugestoes").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("confirmado", false)).count ?? 0, 0)
      : 0,
    seguro("robô", async () => (await supabase.from("bot_settings").select("bot_pausado, banner_precisam").eq("tenant_id", tenantId).maybeSingle()).data, null),
    ehDono
      ? seguro(
          "o teste grátis",
          async () => {
            const [testeSemCartao, { data: assinatura }] = await Promise.all([
              lerTesteGratis(supabase, tenantId),
              supabase.from("subscriptions").select("status, created_at, stripe_customer_id").eq("tenant_id", tenantId).maybeSingle(),
            ]);
            let diasDeTeste: number | null = null;
            const a = assinatura as Assinatura;
            if (!testeSemCartao?.cartao_em && testeSemCartao) {
              // Sem cartão: o aviso próprio, logo abaixo, cuida da contagem.
            } else if (a && (a.status === "trial" || a.status === "trialing") && a.created_at) {
              let fim = new Date(a.created_at).getTime() + 14 * 24 * 60 * 60 * 1000;
              // Data real da Stripe (guardada por 10 minutos); se falhar, fica a conta de 14 dias.
              try {
                if (a.stripe_customer_id) fim = (await getFimDoTeste(a.stripe_customer_id)) ?? fim;
              } catch {}
              const dias = Math.ceil((fim - Date.now()) / (24 * 60 * 60 * 1000));
              if (dias >= 0 && dias <= 60) diasDeTeste = dias;
            }
            return { testeSemCartao, diasDeTeste };
          },
          { testeSemCartao: null as TesteGratis | null, diasDeTeste: null as number | null },
        )
      : { testeSemCartao: null as TesteGratis | null, diasDeTeste: null as number | null },
    // Consumo das conversas da IA no mês (avisos de 80/90/100%). Antes, credita compras de crédito já pagas
    // que ainda não foram confirmadas (cliente que fechou a aba do pagamento antes de voltar).
    ehDono
      ? seguro("o uso da IA", async () => {
          await reconciliarCreditos(supabase);
          return await obterResumoUso(supabase);
        }, null as ResumoUso | null)
      : null,
    // "Precisam de você" = cliente (ou robô pedindo ajuda) falou por último. Vale para dono e profissional.
    seguro("conversas aguardando", async () => (await supabase.rpc("conversas_humano_resumo", { p_tenant: tenantId })).data, null),
    // Pedidos esperando a aprovação da equipe.
    seguro("pedidos", async () => (await supabase.from("pedidos").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "novo")).count ?? 0, 0),
    // Tarefas e lembretes do CRM de hoje ou atrasados. A RLS limita o que cada usuário vê.
    seguro("tarefas do CRM", () => resumoTarefasCrm(supabase), { hoje: 0, atrasadas: 0, mes: 0 }),
    // Diagnóstico obrigatório do 1º acesso: só o dono responde.
    ehDono ? seguro("o diagnóstico", async () => (await supabase.rpc("diagnostico_meu")).data, null) : null,
    // Aviso de evolução (ponto de partida ou revisão de 6 meses): só vale quando não há diagnóstico pendente.
    ehDono ? seguro("a evolução", async () => (await supabase.rpc("evolucao_pendencia")).data, null) : null,
  ]);

  const roboStatus: "ativo" | "pausado" | "sem-whatsapp" | null = ehDono
    ? !conta || conta.status !== "ativo"
      ? "sem-whatsapp"
      : botCfg?.bot_pausado
        ? "pausado"
        : "ativo"
    : null;
  const whatsappEmErro = ehDono && conta?.status === "erro";
  const automacoesPausadasAte: string | null =
    ehDono && conta?.automacoes_pausadas_ate && new Date(conta.automacoes_pausadas_ate) > new Date()
      ? conta.automacoes_pausadas_ate
      : null;
  const testeSemCartao = teste.testeSemCartao;
  const diasDeTeste = teste.diasDeTeste;
  const aguardandoHumano = botCfg?.banner_precisam === false ? 0 : Number((resumoHumano as { precisam?: number } | null)?.precisam ?? 0);

  type DiagnosticoMeu = { obrigatorio: boolean; respostas: Respostas; etapa: number };
  // Admin vendo a conta do cliente (somente leitura): sem o diagnóstico obrigatório na frente das telas.
  const verComo = Boolean((perfil as { somente_leitura?: boolean | null }).somente_leitura);
  const diagnostico =
    !verComo && diagnosticoBruto && (diagnosticoBruto as { obrigatorio?: boolean }).obrigatorio ? (diagnosticoBruto as DiagnosticoMeu) : null;
  const evolucaoPendente: string | null = !diagnostico ? ((evolucaoBruta as string | null) ?? null) : null;

  const diasSemCartao = testeSemCartao ? Math.max(0, Math.ceil((Date.parse(testeSemCartao.fim) - Date.now()) / 86400000)) : 0;

  const alertHrefs = [
    ...(chamadosAbertos > 0 ? ["/assinatura"] : []),
    ...(aguardandoHumano > 0 ? ["/conversas"] : []),
    ...(pedidosParaAprovar > 0 ? ["/pedidos"] : []),
    ...(sugestoesPendentes > 0 ? ["/base-conhecimento"] : []),
    ...(tarefasCrm.hoje + tarefasCrm.atrasadas > 0 ? ["/crm"] : []),
  ];

  return (
    <AppShell
      role={role}
      permissoes={perfil.permissoes}
      admin={Boolean((perfil as { is_platform_admin?: boolean | null }).is_platform_admin)}
      verComo={verComo}
      negocio={tenantNome}
      nome={perfil.nome}
      alertHrefs={alertHrefs}
      roboStatus={roboStatus}
      termos={termos}
      suporte={{
        plano: PLANO_LABEL[(perfil.tenants as unknown as { plano?: PlanoId } | null)?.plano ?? "essencial"],
        email: user.email ?? undefined,
      }}
    >
        {verComo && <FaixaVerComo negocio={tenantNome} />}
        {diasDeTeste !== null && (
          <Alert tone="info" icon={Clock} action={{ href: "/assinatura", label: "Minha assinatura" }}>
            {diasDeTeste === 0
              ? "Hoje é o último dia do seu teste grátis."
              : diasDeTeste === 1
                ? "Falta 1 dia para acabar o seu teste grátis."
                : `Faltam ${diasDeTeste} dias para acabar o seu teste grátis.`}{" "}
            Depois dele, a cobrança do plano segue normalmente. Você pode cancelar quando quiser.
          </Alert>
        )}
        {testeSemCartao && !testeSemCartao.cartao_em && (
          <Alert
            tone={diasSemCartao <= 0 ? "danger" : diasSemCartao <= 15 ? "warn" : "info"}
            icon={Clock}
            action={{ href: "/assinatura", label: "Cadastrar cartão (R$ 0)" }}
          >
            {diasSemCartao <= 0
              ? "Seu período grátis terminou e o robô está pausado. Cadastre o cartão para ele voltar a atender. Seus dados estão guardados."
              : `Período grátis até ${dataBr(testeSemCartao.fim)} (${diasSemCartao} ${diasSemCartao === 1 ? "dia" : "dias"}). Cadastre o cartão para o robô não parar: nada é cobrado antes dessa data.`}
          </Alert>
        )}
        {relatorioAviso && <AvisoRelatorio id={relatorioAviso.id} texto={relatorioAviso.texto} />}
        {resumoUso && <UsoIaAviso resumo={resumoUso} />}
        {tarefasCrm.hoje + tarefasCrm.atrasadas > 0 && (
          <Alert tone="info" icon={ListChecks} action={{ href: "/crm?view=tarefas", label: "Ver tarefas" }}>
            {tarefasCrm.hoje > 0
              ? `Você tem ${tarefasCrm.hoje} ${tarefasCrm.hoje === 1 ? "tarefa ou lembrete" : "tarefas e lembretes"} do CRM para hoje`
              : "Você tem tarefas do CRM atrasadas"}
            {tarefasCrm.atrasadas > 0 && tarefasCrm.hoje > 0 ? ` e ${tarefasCrm.atrasadas} atrasada${tarefasCrm.atrasadas === 1 ? "" : "s"}` : ""}
            {tarefasCrm.mes > 0 ? `. No mês, são ${tarefasCrm.mes} a fazer.` : "."}
          </Alert>
        )}
        {evolucaoPendente && (
          <Alert tone="info" icon={TrendingUp} action={{ href: "/relatorios/evolucao", label: "Preencher" }}>
            {evolucaoPendente === "revisao"
              ? "Faz 6 meses: atualize os números do negócio para ver a sua evolução."
              : "Falta o ponto de partida do negócio. Leva cerca de 3 minutos e mostra o seu retorno com a ivva."}
          </Alert>
        )}
        <AvisoPedidos quantos={pedidosParaAprovar} />
        <AvisoAtendimento quantos={aguardandoHumano} />
        {whatsappEmErro && (
          <Alert tone="danger" action={{ href: "/canais", label: "Reconectar" }}>
            O WhatsApp parou de enviar mensagens e os clientes estão sem resposta. Reconecte para restabelecer o atendimento.
          </Alert>
        )}
        {!whatsappEmErro && automacoesPausadasAte && (
          <Alert tone="warn">
            Disparos automáticos pausados até{" "}
            {new Date(automacoesPausadasAte).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            por segurança de qualidade do número. O atendimento a clientes continua normal.
          </Alert>
        )}
        {role === "dono" && (
          <Suspense fallback={null}>
            <ImplantacaoVolta />
          </Suspense>
        )}
        <TravaLeitura role={role} permissoes={perfil.permissoes}>{children}</TravaLeitura>
        {role === "dono" && !diagnostico && (
          <Suspense fallback={null}>
            <ImplantacaoContinuar />
          </Suspense>
        )}
        {diagnostico && (
          <DiagnosticoObrigatorio
            nome={perfil.nome ?? ""}
            negocio={tenantNome}
            respostasIniciais={diagnostico.respostas ?? {}}
            etapaInicial={diagnostico.etapa ?? 0}
          />
        )}
    </AppShell>
  );
}

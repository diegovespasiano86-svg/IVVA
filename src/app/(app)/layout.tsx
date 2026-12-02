import TravaLeitura from "@/components/trava-leitura";
import AvisoAtendimento from "@/components/aviso-atendimento";
import AvisoPedidos from "@/components/aviso-pedidos";
import ProximoPasso from "@/components/proximo-passo";
import { PLANO_LABEL, type PlanoId } from "@/lib/planos";
import { getFimDoTeste, buscarSessaoPagaPorEmail } from "@/lib/stripe";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AppShell from "@/components/app-shell";
import Alert from "@/components/alert";
import { ListChecks, Clock, TrendingUp } from "lucide-react";
import { resumoTarefasCrm } from "@/lib/crm-tarefas";
import UsoIaAviso from "@/components/uso-ia-aviso";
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
    .select("nome, role, permissoes, tenant_id, is_platform_admin, tenants(nome, segmento, termos, plano)")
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
  let whatsappEmErro = false;
  let automacoesPausadasAte: string | null = null;
  let chamadosAbertos = 0;
  let sugestoesPendentes = 0;
  let testeSemCartao = null as TesteGratis | null;
  let roboStatus: "ativo" | "pausado" | "sem-whatsapp" | null = null;
  let resumoUso: ResumoUso | null = null;
  let diasDeTeste: number | null = null;
  if (role === "dono") {
    const [{ data: conta }, { count }, { count: sugestoesCount }, { data: botCfg }] = await Promise.all([
      supabase
        .from("whatsapp_accounts")
        .select("status, automacoes_pausadas_ate")
        .eq("tenant_id", perfil.tenant_id)
        .maybeSingle(),
      supabase
        .from("help_requests")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", perfil.tenant_id)
        .neq("status", "resolvido"),
      supabase
        .from("knowledge_base_sugestoes")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", perfil.tenant_id)
        .eq("confirmado", false),
      supabase
        .from("bot_settings")
        .select("bot_pausado")
        .eq("tenant_id", perfil.tenant_id)
        .maybeSingle(),
    ]);
    roboStatus =
      !conta || conta.status !== "ativo" ? "sem-whatsapp" : botCfg?.bot_pausado ? "pausado" : "ativo";
    whatsappEmErro = conta?.status === "erro";
    if (conta?.automacoes_pausadas_ate && new Date(conta.automacoes_pausadas_ate) > new Date()) {
      automacoesPausadasAte = conta.automacoes_pausadas_ate;
    }
    chamadosAbertos = count ?? 0;

    // Dias que faltam do teste grátis. Falha aqui nunca derruba a tela.
    try {
      testeSemCartao = await lerTesteGratis(supabase, perfil.tenant_id);
      const { data: assinatura } = await supabase
        .from("subscriptions")
        .select("status, created_at, stripe_customer_id")
        .eq("tenant_id", perfil.tenant_id)
        .maybeSingle();
      if (!testeSemCartao?.cartao_em && testeSemCartao) {
        // Sem cartão: o aviso próprio, logo abaixo, cuida da contagem.
      } else if (assinatura && (assinatura.status === "trial" || assinatura.status === "trialing") && assinatura.created_at) {
        let fim = new Date(assinatura.created_at).getTime() + 14 * 24 * 60 * 60 * 1000;
        // Data real da Stripe (vale também para teste estendido); se falhar, fica a conta de 14 dias.
        try {
          if (assinatura.stripe_customer_id) fim = (await getFimDoTeste(assinatura.stripe_customer_id)) ?? fim;
        } catch {}
        const dias = Math.ceil((fim - Date.now()) / (24 * 60 * 60 * 1000));
        if (dias >= 0 && dias <= 60) diasDeTeste = dias;
      }
    } catch (err) {
      console.error("[layout] falha ao ler o teste grátis", err);
    }
    sugestoesPendentes = sugestoesCount ?? 0;

    // Consumo das conversas da IA no mês (avisos de 80/90/100%). Antes, credita
    // compras de crédito já pagas que ainda não foram confirmadas (cliente que
    // fechou a aba do pagamento antes de voltar). Falha aqui nunca derruba a tela.
    try {
      await reconciliarCreditos(supabase);
      resumoUso = await obterResumoUso(supabase);
    } catch (err) {
      console.error("[layout] falha ao ler o uso da IA", err);
    }
  }

  // Intervenção humana pendente é o alerta mais crítico do app — cliente
  // real esperando resposta agora — então vale tanto pro dono quanto pro
  // profissional (os dois têm acesso a SAC) e nunca fica atrás de plano:
  // segurança/reputação do negócio do cliente não é feature paga.
  // "Precisam de você" = cliente (ou robô pedindo ajuda) falou por último. Conversa em que a equipe já
  // respondeu (inclusive pelo celular) espera o cliente e não entra no alarme.
  const { data: resumoHumano } = await supabase.rpc("conversas_humano_resumo", { p_tenant: perfil.tenant_id });
  const { data: cfgBanner } = await supabase.from("bot_settings").select("banner_precisam").eq("tenant_id", perfil.tenant_id).maybeSingle();
  const aguardandoHumano = cfgBanner?.banner_precisam === false ? 0 : Number((resumoHumano as { precisam?: number } | null)?.precisam ?? 0);

  // Pedidos esperando a aprovação da equipe (a tabela só tem linhas em negócios que vendem pelo robô).
  let pedidosParaAprovar = 0;
  try {
    const { count } = await supabase.from("pedidos").select("id", { count: "exact", head: true }).eq("tenant_id", perfil.tenant_id).eq("status", "novo");
    pedidosParaAprovar = count ?? 0;
  } catch (err) {
    console.error("[layout] falha ao contar pedidos", err);
  }

  // Tarefas e lembretes do CRM marcados para hoje (ou atrasados): sobem como aviso no topo e no sino.
  // A RLS já limita: administrador vê as do negócio, usuário só as dele. Falha aqui nunca derruba a tela.
  let tarefasCrm = { hoje: 0, atrasadas: 0, mes: 0 };
  try {
    tarefasCrm = await resumoTarefasCrm(supabase);
  } catch (err) {
    console.error("[layout] falha ao ler tarefas do CRM", err);
  }

  // Diagnóstico obrigatório do 1º acesso (negócios criados a partir de 24/11/2026): só o dono responde.
  // Falha aqui nunca derruba a tela nem bloqueia o acesso.
  type DiagnosticoMeu = { obrigatorio: boolean; respostas: Respostas; etapa: number };
  let diagnostico = null as DiagnosticoMeu | null;
  if (role === "dono") {
    try {
      const { data } = await supabase.rpc("diagnostico_meu");
      if (data && (data as { obrigatorio?: boolean }).obrigatorio) diagnostico = data as DiagnosticoMeu;
    } catch (err) {
      console.error("[layout] falha ao ler o diagnóstico", err);
    }
  }

  // Aviso para o administrador: falta o ponto de partida ou a revisão de 6 meses venceu.
  let evolucaoPendente: string | null = null;
  if (role === "dono" && !diagnostico) {
    const { data } = await supabase.rpc("evolucao_pendencia");
    evolucaoPendente = (data as string | null) ?? null;
  }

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
        <TravaLeitura role={role} permissoes={perfil.permissoes}>{children}</TravaLeitura>
        {role === "dono" && !diagnostico && <ProximoPasso termos={termos} />}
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

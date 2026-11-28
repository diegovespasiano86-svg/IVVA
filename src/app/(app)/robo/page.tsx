import PageHeader from "@/components/page-header";
import { Bot, FlaskConical } from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import AssistantForm from "./assistant-form";
import LinkPublico from "./link-publico";
import BotSettingsForm from "./bot-settings-form";
import { temRecurso } from "@/lib/planos";
import { Dica } from "@/components/dica";
import Organizador from "../base-conhecimento/organizador";
import GuiaIvva from "../base-conhecimento/guia-ivva";
import { carregarGuia } from "@/lib/guia-robo";

// A leitura de um texto grande com IA pode passar do tempo padrão.
export const maxDuration = 60;

export default async function RoboPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: perfil } = await supabase
    .from("users")
    .select("role, tenants(identidade_assistente, plano, antecedencia_minima_horas)")
    .eq("id", user?.id ?? "")
    .maybeSingle();

  const isDono = perfil?.role === "dono";

  const tenant = perfil?.tenants as unknown as {
    identidade_assistente: {
      nome_assistente?: string;
      tom?: string;
      regras?: string[];
      horario_atendimento?: string;
      voz?: string;
    } | null;
    plano: string;
    antecedencia_minima_horas?: number | null;
  } | null;

  const audioLiberado = temRecurso(tenant?.plano, "resposta_por_audio");
  const filaEsperaLiberada = temRecurso(tenant?.plano, "fila_espera");
  const reengajamentoLiberado = temRecurso(tenant?.plano, "reengajamento_automatico");
  const adminWhatsappLiberado = temRecurso(tenant?.plano, "admin_pelo_whatsapp");

  if (!isDono) {
    return (
      <div>
        <h1 className="font-display text-[22px] font-extrabold">
          Configuração do robô
        </h1>
        <div className="card mt-5 px-6 py-14 text-center text-[13px] text-ink-faint">
          Só o dono do negócio configura o robô.
        </div>
      </div>
    );
  }

  const [{ data: conta }, { data: botSettings }, guia] = await Promise.all([
    supabase
      .from("whatsapp_accounts")
      .select("status, is_coexistence")
      .maybeSingle(),
    // Ainda não existe linha pra todo tenant (só é criada quando o dono
    // salva pela primeira vez) — maybeSingle cobre o caso de não existir.
    supabase.from("bot_settings").select("*").maybeSingle(),
    carregarGuia(supabase),
  ]);

  return (
    <div>
      <PageHeader icon={Bot} title="Configuração do robô" subtitle="Como a ivva conversa, vende e trabalha por você no WhatsApp." />

      {!conta && (
        <a
          href="/canais"
          className="mb-4 block rounded-[12px] border border-purple/30 bg-purple/5 px-4 py-3 text-[13px] font-semibold text-purple"
        >
          Seu WhatsApp ainda não está conectado — pode configurar tudo aqui
          antes, mas o robô só atende de verdade depois de conectar em
          Canais →
        </a>
      )}

      {conta?.is_coexistence && (
        <div className="mb-4 rounded-[12px] border border-coral/30 bg-coral/5 px-4 py-3.5">
          <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-extrabold text-coral">
            ⚠️ Observação — WhatsApp conectado em modo &ldquo;app + ivva juntos&rdquo;
          </p>
          <p className="text-[12.5px] leading-relaxed text-ink">
            Seu número continua funcionando no app do WhatsApp Business do
            celular ao mesmo tempo que a ivva atende por ele. Combine isso
            com sua equipe antes de usar:
          </p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-[12.5px] leading-relaxed text-ink">
            <li>Conversas em <b>grupo</b> não sincronizam com a ivva.</li>
            <li>
              Mensagens de <b>&quot;ver uma vez&quot;</b> e{" "}
              <b>localização ao vivo</b> ficam desativadas.
            </li>
            <li>
              <b>Listas de transmissão</b> viram só-leitura — não dá mais
              pra criar novas pelo app.
            </li>
          </ul>
        </div>
      )}

      <section className="card mb-4 px-5 py-4">
        <p className="text-[14px] font-bold">Cole tudo ou envie um arquivo</p>
        <p className="mb-3 text-[12.5px] text-ink-soft">
          A Ivva separa personalidade, regras, horários, serviços, produtos e preços, e cadastra cada um no lugar certo.
        </p>
        <Organizador principal />
      </section>

      <GuiaIvva guia={guia} />

      <div className="card mb-4 flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ece9fc] text-purple">
            <FlaskConical size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-bold">Calibrar o robô</p>
            <p className="text-[12.5px] text-ink-soft">
              Faça 5 perguntas típicas dos seus clientes no simulador. Se alguma resposta sair errada, clique em 👎, escreva a resposta certa e ela vai para a base de conhecimento.
            </p>
          </div>
        </div>
        <Dica lado="baixo" texto="Teste o robô como cliente e corrija o que ele errar.">
          <Link href="/robo/simulador" className="btn btn-primary btn-md">
            Começar a calibrar
          </Link>
        </Dica>
      </div>

      <LinkPublico />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card px-5 py-4">
          <p className="mb-1 text-[14px] font-bold">
            Personalidade do atendimento
          </p>
          <p className="mb-3 text-[12px] text-ink-faint">
            Como a ivva se apresenta e conversa com seus clientes no
            WhatsApp.
          </p>
          <AssistantForm key={JSON.stringify([tenant?.identidade_assistente, tenant?.antecedencia_minima_horas])} identidade={tenant?.identidade_assistente ?? null} antecedenciaHoras={tenant?.antecedencia_minima_horas ?? 0} />
        </div>

        <div className="card px-5 py-4">
          <p className="mb-1 text-[14px] font-bold">
            Pós-venda, vendas e automações
          </p>
          <p className="mb-4 text-[12px] text-ink-faint">
            Pós-venda, reengajamento, aniversário e o canal de comandos que
            você usa pra falar com o robô como dono.
          </p>
          <BotSettingsForm
            settings={botSettings}
            audioLiberado={audioLiberado}
            filaEsperaLiberada={filaEsperaLiberada}
            reengajamentoLiberado={reengajamentoLiberado}
            adminWhatsappLiberado={adminWhatsappLiberado}
          />
        </div>
      </div>
    </div>
  );
}

import AbasRobo from "@/components/abas-robo";
import { createClient } from "@/lib/supabase/server";
import AssistantForm from "./assistant-form";
import Auditoria from "../base-conhecimento/auditoria";
import { LIMITE_TEXTO_LONGO } from "@/lib/blocos-conhecimento";
import LinkPublico from "./link-publico";
import TermosForm from "../conta/termos-form";
import { termosDoSegmento, limparTermosPersonalizados } from "@/lib/termos";
import { getSegmento } from "@/lib/segmentos";
import { pode } from "@/lib/permissoes";
import { resumoHorario, type HorariosSemana } from "@/lib/horario";
import { linkBloco } from "@/lib/implantacao-link";
export default async function RoboPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: perfil } = await supabase
    .from("users")
    .select("role, permissoes, tenants(identidade_assistente, plano, antecedencia_minima_horas, segmento, termos, horarios_semana)")
    .eq("id", user?.id ?? "")
    .maybeSingle();

  const isDono = pode(perfil, "robo", "ver");

  const tenant = perfil?.tenants as unknown as {
    identidade_assistente: {
      nome_assistente?: string;
      tom?: string;
      regras?: string[];
      horario_atendimento?: string;
      voz?: string;
      voz_timbre?: string;
    } | null;
    plano: string;
    antecedencia_minima_horas?: number | null;
    segmento: string | null;
    termos: unknown;
    horarios_semana: HorariosSemana | null;
  } | null;

  if (!isDono) {
    return (
      <div>
        <h1 className="font-display text-[22px] font-extrabold">
          Meu robô
        </h1>
        <div className="card mt-5 px-6 py-14 text-center text-[13px] text-ink-faint">
          Só o dono do negócio configura o robô.
        </div>
      </div>
    );
  }

  const { data: conta } = await supabase
    .from("whatsapp_accounts")
    .select("status, is_coexistence")
    .maybeSingle();

  const { data: base } = await supabase.from("knowledge_base").select("id, conteudo").order("created_at", { ascending: true });

  return (
    <div>
      <AbasRobo ativa="/robo" />

      {!conta && perfil?.role === "dono" && (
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

      {pode(perfil, "robo") && (
        <div className="max-w-[760px]">
          <Auditoria
            base={(base ?? []).filter((e) => e.conteudo.length <= LIMITE_TEXTO_LONGO).map((e) => ({ id: e.id, texto: e.conteudo }))}
            regras={tenant?.identidade_assistente?.regras ?? []}
          />
        </div>
      )}

      {pode(perfil, "robo") && <LinkPublico />}

      <div className="card max-w-[760px] px-5 py-4">
        <p className="mb-1 text-[14px] font-bold">
          Personalidade do atendimento
        </p>
        <p className="mb-3 text-[12px] text-ink-faint">
          Como a ivva se apresenta e conversa com seus clientes no
          WhatsApp.
        </p>
        <AssistantForm
          key={JSON.stringify([tenant?.identidade_assistente, tenant?.antecedencia_minima_horas])}
          identidade={tenant?.identidade_assistente ?? null}
          antecedenciaHoras={tenant?.antecedencia_minima_horas ?? 0}
          horarioNegocio={tenant?.horarios_semana ? resumoHorario(tenant.horarios_semana) : null}
          linkHorario={linkBloco("horario")}
        />
      </div>

      {perfil?.role === "dono" && (
        <div className="mt-4 max-w-[760px]">
          <TermosForm
            padrao={termosDoSegmento(tenant?.segmento)}
            atuais={limparTermosPersonalizados(tenant?.termos)}
            nichoNome={getSegmento(tenant?.segmento ?? "")?.nome ?? "Outro tipo de negócio"}
          />
        </div>
      )}
    </div>
  );
}

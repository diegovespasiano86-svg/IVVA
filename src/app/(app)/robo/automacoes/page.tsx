import { Zap } from "lucide-react";
import PageHeader from "@/components/page-header";
import SubAbas, { ABAS_AUTOMACOES } from "@/components/sub-abas";
import { createClient } from "@/lib/supabase/server";
import { temRecurso } from "@/lib/planos";
import BotSettingsForm from "../bot-settings-form";
import { pode } from "@/lib/permissoes";

export default async function AutomacoesDoRoboPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes, tenants(plano)").eq("id", user?.id ?? "").maybeSingle();

  if (!perfil || !pode(perfil, "robo", "ver")) {
    return <div className="card px-6 py-14 text-center text-[13px] text-ink-faint">Só o dono do negócio configura o robô.</div>;
  }

  const plano = (perfil.tenants as unknown as { plano: string } | null)?.plano;
  // Ainda não existe linha pra todo tenant (só é criada quando o dono salva pela primeira vez).
  const { data: botSettings } = await supabase.from("bot_settings").select("*").maybeSingle();

  return (
    <div>
      <PageHeader icon={Zap} title="Automações do robô" subtitle="Ligue, desligue e ajuste o que o robô faz sozinho." />
      <SubAbas rotulo="Áreas das automações" abas={ABAS_AUTOMACOES} ativa="/robo/automacoes" />
      <div className="card max-w-[760px] px-5 py-4">
        <p className="mb-1 text-[14px] font-bold">O que o robô faz sozinho</p>
        <p className="mb-4 text-[12px] text-ink-faint">
          Mensagem depois da venda, chamar quem sumiu, parabéns no aniversário e os comandos que você manda ao robô pelo WhatsApp.
        </p>
        <BotSettingsForm
          settings={botSettings}
          audioLiberado={temRecurso(plano, "resposta_por_audio")}
          filaEsperaLiberada={temRecurso(plano, "fila_espera")}
          reengajamentoLiberado={temRecurso(plano, "reengajamento_automatico")}
          adminWhatsappLiberado={temRecurso(plano, "admin_pelo_whatsapp")}
        />
      </div>
    </div>
  );
}

import { createClient } from "@/lib/supabase/server";
import { resumoHorario, type HorariosSemana } from "@/lib/horario";
import RegrasForm from "./regras-form";
import { lerQuebraGelo, type QuebraGelo } from "@/lib/quebra-gelo";
import { lerEstilo } from "@/lib/estilo-robo";

/** As regras do robô com o que já está salvo. Usado na tela do robô e na implantação. */
export default async function RegrasConteudo({ linkHorario }: { linkHorario: string }) {
  const supabase = await createClient();
  const [{ data: s }, { data: estagios }, { data: negocio }] = await Promise.all([
    supabase.from("bot_settings").select("*").maybeSingle(),
    supabase.from("funnel_stages").select("key, label").order("posicao", { ascending: true }),
    supabase.from("tenants").select("nome, identidade_assistente, horario_abertura, horario_fechamento, dias_funcionamento, horarios_semana").maybeSingle(),
  ]);
  // Com horário próprio do robô (caso antigo mantido), as Regras mostram e salvam o horário dele, como antes.
  const proprio = Boolean((s as { atende_horario_proprio?: boolean } | null)?.atende_horario_proprio);
  const horarios = proprio ? null : ((negocio?.horarios_semana as HorariosSemana | null) ?? null);

  const identidade = negocio?.identidade_assistente as { nome_assistente?: string; quebra_gelo?: QuebraGelo; estilo?: unknown } | null;

  return (
    <RegrasForm
      key={s?.updated_at ?? "novo"}
      salvo={s}
      estagios={estagios ?? []}
      agenda={{ de: negocio?.horario_abertura ?? "09:00", ate: negocio?.horario_fechamento ?? "19:00", dias: negocio?.dias_funcionamento ?? [1, 2, 3, 4, 5] }}
      horarioNegocio={horarios ? resumoHorario(horarios) : null}
      linkHorario={linkHorario}
      quebraGelo={lerQuebraGelo(identidade?.quebra_gelo)}
      estilo={lerEstilo(identidade?.estilo)}
      assistente={identidade?.nome_assistente ?? ""}
      negocio={negocio?.nome ?? ""}
    />
  );
}

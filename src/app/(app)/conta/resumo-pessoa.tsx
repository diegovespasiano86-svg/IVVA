import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Resumo de uma pessoa da equipe, visto pelo administrador: agenda, atendimento, contatos e faturamento. */
export default async function ResumoPessoa({ supabase, userId, professionalId }: { supabase: SupabaseClient; userId: string; professionalId: string | null }) {
  const agora = new Date();
  // Mês corrente no horário de Brasília.
  const mes = agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
  const inicioMes = new Date(`${mes}-01T00:00:00-03:00`).toISOString();
  const nenhum = "00000000-0000-0000-0000-000000000000";
  const prof = professionalId ?? nenhum;
  const contar = { count: "exact" as const, head: true };

  const [proximos, atendidos, conversas, contatos, pagamentos, google] = await Promise.all([
    supabase.from("appointments").select("id", contar).eq("professional_id", prof).eq("status", "agendado").gte("data_hora", agora.toISOString()),
    supabase.from("appointments").select("id", contar).eq("professional_id", prof).eq("status", "concluido").gte("data_hora", inicioMes),
    supabase.from("conversations").select("id", contar).eq("assigned_user_id", userId).eq("status", "humano"),
    supabase.from("contacts").select("id", contar).eq("professional_id", prof),
    supabase.from("payments").select("valor_total, comissao_calculada").eq("professional_id", prof).gte("created_at", inicioMes).limit(5000),
    supabase.from("google_agenda_conexoes").select("ativo").eq("user_id", userId).maybeSingle(),
  ]);
  const faturado = (pagamentos.data ?? []).reduce((s, p) => s + Number(p.valor_total ?? 0), 0);
  const comissao = (pagamentos.data ?? []).reduce((s, p) => s + Number(p.comissao_calculada ?? 0), 0);

  const numeros = [
    { rotulo: "Próximos horários", valor: String(proximos.count ?? 0) },
    { rotulo: "Concluídos no mês", valor: String(atendidos.count ?? 0) },
    { rotulo: "Conversas com a pessoa", valor: String(conversas.count ?? 0) },
    { rotulo: "Contatos próprios", valor: String(contatos.count ?? 0) },
    { rotulo: "Faturado no mês", valor: brl.format(faturado) },
    { rotulo: "Comissão no mês", valor: brl.format(comissao) },
  ];

  return (
    <div className="mt-2.5 w-full">
      <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {numeros.map((n) => (
          <div key={n.rotulo} className="rounded-[10px] bg-surface-soft px-2.5 py-1.5">
            <dt className="text-[10.5px] font-semibold text-ink-faint">{n.rotulo}</dt>
            <dd className="text-[14px] font-extrabold tabular-nums">{n.valor}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-faint">
        <span>Google Agenda: {google.data?.ativo ? "conectado" : "não conectado"}</span>
        {professionalId ? (
          <Link href={`/calendario?pessoa=${professionalId}`} className="font-bold text-purple underline-offset-2 hover:underline">
            Ver agenda
          </Link>
        ) : (
          <span>Fora da agenda</span>
        )}
      </p>
    </div>
  );
}

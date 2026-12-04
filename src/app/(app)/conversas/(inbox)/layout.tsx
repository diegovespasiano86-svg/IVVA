import { createClient } from "@/lib/supabase/server";
import AutoRefresh from "@/components/auto-refresh";
import InboxShell, { type InboxItem } from "./inbox-shell";
import "./whats.css";
import { estadoRobo } from "@/lib/robo-atendimento";

const JANELA_MS = 24 * 60 * 60 * 1000;
// Motivos em que a conversa foi para uma pessoa sem o robô pedir ajuda: não é chamado de SAC.
const NAO_E_SAC = /^(administrador (atendeu|respondeu)|assumida pelo|atendimento só humano|silenciado|fora do horário)/i;

export default async function InboxLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();

  const { data: conversas } = await supabase
    .from("conversations")
    .select("id, status, created_at, updated_at, handoff_motivo, assigned_user_id, contacts(nome, telefone, favorito, robo_modo, robo_silenciado_ate)")
    .order("updated_at", { ascending: false })
    .limit(100);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: equipe } = await supabase.from("users").select("id, nome");
  const nomePorId = new Map((equipe ?? []).map((u) => [u.id, u.nome as string]));

  const ids = (conversas ?? []).map((c) => c.id);

  // Uma consulta só pras mensagens recentes (em vez de uma por conversa).
  const { data: msgs } = ids.length
    ? await supabase
        .from("messages")
        .select("conversation_id, remetente, conteudo, created_at")
        .in("conversation_id", ids)
        .order("created_at", { ascending: false })
        .limit(1500)
    : { data: [] };

  const ultima = new Map<string, { conteudo: string; remetente: InboxItem["autor"]; created_at: string }>();
  const ultimaDoCliente = new Map<string, string>();
  const semResposta = new Map<string, number>();
  const respondida = new Set<string>();
  for (const m of msgs ?? []) {
    // vem da mais nova para a mais antiga: conta as do cliente até a última resposta
    if (m.remetente !== "contato") respondida.add(m.conversation_id);
    else if (!respondida.has(m.conversation_id)) semResposta.set(m.conversation_id, (semResposta.get(m.conversation_id) ?? 0) + 1);
    if (!ultima.has(m.conversation_id)) {
      ultima.set(m.conversation_id, {
        conteudo: m.conteudo,
        remetente: m.remetente as InboxItem["autor"],
        created_at: m.created_at,
      });
    }
    if (m.remetente === "contato" && !ultimaDoCliente.has(m.conversation_id)) {
      ultimaDoCliente.set(m.conversation_id, m.created_at);
    }
  }

  const items: InboxItem[] = (conversas ?? []).map((c) => {
    const contato = c.contacts as unknown as { nome: string; telefone: string; favorito: boolean | null; robo_modo: string | null; robo_silenciado_ate: string | null } | null;
    const u = ultima.get(c.id);
    const doCliente = ultimaDoCliente.get(c.id);
    return {
      id: c.id,
      nome: contato?.nome ?? "Contato",
      telefone: contato?.telefone ?? null,
      status: c.status as InboxItem["status"],
      // SAC = o robô pediu ajuda. Dono/equipe que respondeu (celular ou app) não é SAC.
      sac: !!c.handoff_motivo && !NAO_E_SAC.test(c.handoff_motivo),
      previa: u?.conteudo ?? null,
      autor: u?.remetente ?? null,
      quando: u?.created_at ?? c.updated_at ?? c.created_at,
      atribuidoA: c.assigned_user_id ?? null,
      atribuidoNome: c.assigned_user_id ? nomePorId.get(c.assigned_user_id)?.split(" ")[0] ?? null : null,
      semResposta: semResposta.get(c.id) ?? 0,
      soHumano: Boolean(contato?.favorito) || estadoRobo(contato?.robo_modo, contato?.robo_silenciado_ate).tipo !== "atende",
      janelaAte: doCliente ? new Date(new Date(doCliente).getTime() + JANELA_MS).toISOString() : null,
    };
  });

  return (
    <>
      <AutoRefresh segundos={20} />
      <InboxShell items={items} meuId={user?.id ?? null}>{children}</InboxShell>
    </>
  );
}

import { createClient } from "@/lib/supabase/server";
import { origemDoApp } from "@/lib/origem";
import CopiarLink from "../robo/copiar-link";
import { definirLinkPublico } from "../robo/link-publico-actions";
import { AcoesEspera, NovaEspera } from "./agenda-extra-client";

/** Link para o cliente marcar sozinho: usa o mesmo link público do robô, com as regras de horário dele. */
export async function LinkAgenda({ podeLigar }: { podeLigar: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("robo_publico_estado");
  const estado = data as { ativo: boolean; codigo: string | null } | null;
  const ativo = !!estado?.ativo && !!estado.codigo;
  const url = ativo ? `${await origemDoApp()}/r/${estado!.codigo}/agendar` : null;
  return (
    <section id="link-cliente" className="card mb-4 flex scroll-mt-20 flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold">🔗 Link para o cliente agendar sozinho</p>
        <p className="text-[12.5px] text-ink-soft">O cliente escolhe o serviço e um horário livre, dentro do seu expediente, sem passar pela conversa. O horário entra aqui na agenda e o cliente no CRM.</p>
        <a href="/canais#links" className="text-[12px] font-bold text-purple">Todos os seus links ficam juntos em Canais →</a>
        {url ? <CopiarLink url={url} /> : <p className="mt-1 text-[12px] text-ink-faint">{podeLigar ? "Ligue o link para gerar o endereço." : data === null ? "O administrador liga o link em Meu robô." : "O link está desligado."}</p>}
      </div>
      {podeLigar && (
        <form action={definirLinkPublico}>
          <input type="hidden" name="ativo" value={ativo ? "0" : "1"} />
          <button type="submit" className={ativo ? "btn btn-secondary btn-md" : "btn btn-primary btn-md"}>{ativo ? "Desligar link" : "Ligar link"}</button>
        </form>
      )}
    </section>
  );
}

/** Lista de espera: quem quer um horário que está cheio. O robô também coloca gente aqui pelo WhatsApp. */
export async function ListaEspera({ contatos, profissionais }: { contatos: { id: string; nome: string }[]; profissionais: { id: string; nome: string }[] }) {
  const supabase = await createClient();
  const [{ data: fila }, { data: cfg }] = await Promise.all([
    supabase.from("waitlist").select("id, status, preferencia_horario, created_at, avisado_em, contacts(nome), professionals(nome)").in("status", ["aguardando", "avisado"]).order("created_at").limit(50),
    supabase.from("bot_settings").select("lista_espera_ativo").maybeSingle(),
  ]);
  const fmt = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  return (
    <section id="espera" className="card mb-4 scroll-mt-20 px-5 py-4">
      <p className="text-[14px] font-bold">🕒 Lista de espera <span className="ml-1 rounded-full bg-surface-soft px-2 text-[12px]">{(fila ?? []).length}</span></p>
      <p className="mb-3 text-[12.5px] text-ink-soft">
        Quem quer um horário que está cheio. {cfg?.lista_espera_ativo === false ? "O aviso automático está desligado em Meu robô." : "Quando alguém cancela pelo calendário, a ivva avisa o próximo da fila sozinha."} O aviso pelo WhatsApp só sai para quem falou com você nas últimas 24 h.
      </p>
      {(fila ?? []).length === 0 ? (
        <p className="mb-3 rounded-[10px] bg-surface-soft px-4 py-4 text-center text-[13px] text-ink-faint">Ninguém na lista de espera.</p>
      ) : (
        <ul className="mb-3">
          {(fila ?? []).map((w) => (
            <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2.5 text-[13px] last:border-0">
              <span className="min-w-0">
                <b>{(w.contacts as unknown as { nome: string } | null)?.nome ?? "Cliente"}</b>
                <span className="block text-[12px] text-ink-faint">
                  {w.preferencia_horario || "Qualquer horário"}
                  {(w.professionals as unknown as { nome: string } | null)?.nome ? ` · com ${(w.professionals as unknown as { nome: string }).nome}` : ""} · desde {fmt(w.created_at)}
                  {w.status === "avisado" && w.avisado_em ? ` · avisado em ${fmt(w.avisado_em)}` : ""}
                </span>
              </span>
              <AcoesEspera id={w.id} />
            </li>
          ))}
        </ul>
      )}
      <NovaEspera contatos={contatos} profissionais={profissionais} />
    </section>
  );
}

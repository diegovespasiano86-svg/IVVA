import Guia from "@/components/guia";
import Link from "next/link";
import Palco from "@/components/palco";
import { carregarTermos } from "@/lib/termos-servidor";
import { createClient } from "@/lib/supabase/server";
import { criarAgendamento } from "./actions";
import { BloqueioForm, BloqueiosLista, type BloqueioItem } from "./bloqueio-client";
import CalendarView, { type EventoAgenda } from "./calendar-view";
import HorarioAgendaCard from "./horario-agenda-card";
import { horarioInicial } from "@/lib/horario";
import { lerEndereco } from "@/lib/endereco";
import GoogleAgendaAtalho from "./google-agenda-atalho";
import ProfissionaisCard, { type ProfissionalItem, type ConvitePendenteItem } from "./profissionais-card";
import { obterEscopo, filtroContatosDoProfissional } from "@/lib/escopo-profissional";
import { temRecurso } from "@/lib/planos";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import { SemanaAgenda } from "./resumo-agenda";
import { LinkAgenda, ListaEspera } from "./agenda-extra";

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<{ pessoa?: string; google?: string; novo?: string; ver?: string; bloqueio?: string }> }) {
  const { pessoa, google, novo, ver, bloqueio } = await searchParams;
  const supabase = await createClient();

  // Janela ampla (2 meses pra trás, 6 pra frente) — dá pra navegar bastante
  // sem precisar buscar tudo de novo a cada clique de mês.
  const now = new Date();
  const inicio = new Date(now);
  inicio.setMonth(inicio.getMonth() - 2);
  const fim = new Date(now);
  fim.setMonth(fim.getMonth() + 6);

  const escopo = await obterEscopo(supabase);
  const souDono = escopo?.role !== "profissional";
  const veEquipe = souDono || Boolean(escopo?.veEquipe);
  const mexeEquipe = souDono || Boolean(escopo?.mexeEquipe);
  const meuId = escopo?.professionalId ?? "00000000-0000-0000-0000-000000000000";

  // Profissional agenda só para si e só para a própria base de contatos.
  let consultaContatos = supabase.from("contacts").select("id, nome").order("nome");
  if (!mexeEquipe) {
    consultaContatos = escopo?.professionalId
      ? consultaContatos.or(await filtroContatosDoProfissional(supabase, escopo.professionalId))
      : consultaContatos.eq("id", "00000000-0000-0000-0000-000000000000");
  }
  let consultaProfissionais = supabase.from("professionals").select("id, nome, cor, comissao_pct").order("nome");
  if (!veEquipe) {
    consultaProfissionais = consultaProfissionais.eq("id", escopo?.professionalId ?? "00000000-0000-0000-0000-000000000000");
  }

  const termos = await carregarTermos(supabase);
  const { tipo } = await carregarTipoNegocio(supabase);
  const [{ data: profissionais }, { data: contatos }, { data: agendamentos }, { data: usuariosEquipe }, { data: convitesPendentes }, { data: tenantPlano }, { data: bloqueios }] =
    await Promise.all([
      consultaProfissionais,
      consultaContatos,
      supabase
        .from("appointments")
        .select(
          "id, data_hora, duracao_minutos, servico, status, contacts(id, nome, telefone), professionals(id, nome, cor)",
        )
        .neq("status", "cancelado")
        .or(veEquipe ? "id.not.is.null" : `professional_id.eq.${meuId}`)
        .gte("data_hora", inicio.toISOString())
        .lte("data_hora", fim.toISOString())
        .order("data_hora", { ascending: true }),
      souDono
        ? supabase.from("users").select("id, professional_id")
        : Promise.resolve({ data: [] as { id: string; professional_id: string | null }[] }),
      souDono
        ? supabase
            .from("invites")
            .select("id, nome, email, role")
            .eq("status", "pendente")
            .gt("expires_at", new Date().toISOString())
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as { id: string; nome: string; email: string; role: string }[] }),
      supabase.from("tenants").select("plano, horario_abertura, horario_fechamento, dias_funcionamento, horarios_semana").maybeSingle(),
      supabase
        .from("agenda_bloqueios")
        .select("id, professional_id, tipo, inicio, fim, dia_inteiro, motivo_interno, informar_motivo")
        .gt("fim", inicio.toISOString())
        .lte("inicio", fim.toISOString())
        .order("inicio"),
    ]);

  const enderecoSalvo = souDono ? await lerEndereco(supabase) : null;
  const donoProfissionalId = (usuariosEquipe ?? []).find((u) => u.id === escopo?.userId)?.professional_id ?? null;
  const itensEquipe: ProfissionalItem[] = (profissionais ?? []).map((p) => ({
    id: p.id,
    nome: p.nome,
    cor: p.cor,
    comissao_pct: Number(p.comissao_pct ?? 0),
    ehDono: p.id === donoProfissionalId,
  }));
  const itensConvites: ConvitePendenteItem[] = (convitesPendentes ?? []).map((c) => ({
    id: c.id,
    nome: c.nome,
    email: c.email,
    papel: c.role === "dono" ? "dono" : "profissional",
  }));

  // O que já estava marcado no Google (só para quem escolheu bloquear ou mostrar).
  const { data: ocupados } = await supabase.rpc("google_agenda_ocupados_visiveis");
  const doGoogle: EventoAgenda[] = (
    (ocupados ?? []) as { id: number; professional_id: string | null; inicio: string; fim: string; titulo: string; bloqueia: boolean }[]
  ).map((o) => {
    const prof = (profissionais ?? []).find((p) => p.id === o.professional_id);
    return {
      id: `google-${o.id}`,
      title: `${o.bloqueia ? "Bloqueado" : "Google"} · ${o.titulo}${prof && (profissionais ?? []).length > 1 ? ` (${prof.nome})` : ""}`,
      start: new Date(o.inicio),
      end: new Date(o.fim),
      cor: prof?.cor ?? "#8a8a99",
      contato: o.titulo,
      contatoId: null,
      telefone: null,
      profissional: prof?.nome ?? "—",
      profissionalId: o.professional_id,
      servico: null,
      status: o.bloqueia ? "bloqueado" : "no Google",
      google: true,
    };
  });

  const NOME_TIPO: Record<string, string> = { ferias: "Férias", recesso: "Recesso", folga: "Folga", curso: "Curso", outro: "Ausência" };
  const listaProf = profissionais ?? [];
  const bloqueiosVisiveis = (bloqueios ?? []).filter((b) => veEquipe || b.professional_id === null || b.professional_id === meuId);
  const doBloqueio: EventoAgenda[] = bloqueiosVisiveis.flatMap((b) => {
    const alvos = b.professional_id ? listaProf.filter((p) => p.id === b.professional_id) : listaProf;
    return alvos.map((p) => ({
      id: `bloq-${b.id}-${p.id}`,
      title: `${NOME_TIPO[b.tipo] ?? "Ausência"}${listaProf.length > 1 ? ` · ${p.nome}` : ""}`,
      start: new Date(b.inicio),
      end: new Date(b.fim),
      cor: "#8a8a99",
      contato: b.motivo_interno || NOME_TIPO[b.tipo] || "Ausência",
      contatoId: null,
      telefone: null,
      profissional: p.nome,
      profissionalId: p.id,
      servico: null,
      status: "bloqueado",
      google: true,
      bloqueio: true,
    }));
  });
  const fmtD = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  const itensBloqueio: BloqueioItem[] = bloqueiosVisiveis
    .filter((b) => new Date(b.fim).getTime() > now.getTime())
    .map((b) => ({
      id: b.id,
      quem: b.professional_id ? (listaProf.find((p) => p.id === b.professional_id)?.nome ?? "—") : "Toda a empresa",
      tipo: NOME_TIPO[b.tipo] ?? "Ausência",
      periodo: b.dia_inteiro
        ? `${fmtD(b.inicio)} a ${fmtD(new Date(new Date(b.fim).getTime() - 1000).toISOString())}`
        : `${fmtD(b.inicio)}, ${new Date(b.inicio).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })} às ${new Date(b.fim).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`,
      motivoInterno: b.motivo_interno,
      contaMotivo: b.informar_motivo,
      podeRemover: souDono || (b.professional_id !== null && (mexeEquipe || b.professional_id === meuId)),
    }));

  const eventos: EventoAgenda[] = (agendamentos ?? []).map((ag) => {
    const contato = ag.contacts as unknown as { id: string; nome: string; telefone: string | null } | null;
    const prof = ag.professionals as unknown as { id: string; nome: string; cor: string } | null;
    const inicio = new Date(ag.data_hora);
    const fim = new Date(inicio.getTime() + (ag.duracao_minutos ?? 30) * 60 * 1000);
    return {
      id: ag.id,
      title: `${contato?.nome ?? "Cliente"}${ag.servico ? " · " + ag.servico : ""}`,
      start: inicio,
      end: fim,
      cor: prof?.cor ?? "#8B7FE8",
      contato: contato?.nome ?? "Cliente",
      contatoId: contato?.id ?? null,
      telefone: contato?.telefone ?? null,
      profissional: prof?.nome ?? "—",
      profissionalId: prof?.id ?? null,
      servico: ag.servico,
      status: ag.status,
    };
  });

  const proximo = eventos.filter((e) => e.start.getTime() >= now.getTime() && e.status !== "concluido").sort((a, b) => a.start.getTime() - b.start.getTime())[0];

  const donoNaAgenda = itensEquipe.some((p) => p.ehDono);
  const cartaoEquipe = (
    <ProfissionaisCard
      profissionais={itensEquipe}
      convites={itensConvites}
      mostrarComissao={temRecurso(tenantPlano?.plano, "comissao_automatica")}
    />
  );

  return (
    <div>
      <Palco
        variante="ag"
        olho={`Sua agenda · ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" })}`}
        titulo=""
        realce="Calendário"
        texto={tipo === "produtos" ? "O que sai para o cliente e o que ele vem buscar." : tipo === "ambos" ? "Cores e ícones separam o serviço marcado da entrega e da retirada de produto." : "O robô marca e você atende. Tudo o que entra pelo WhatsApp aparece aqui."}
        lado={proximo ? (
          <a href="#agenda" className="proximo">
            <small>Próximo</small>
            <b>{proximo.start.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}</b>
            <strong className="text-[14px]">{proximo.contato}</strong>
            <span>{proximo.servico ?? "Horário marcado"}{proximo.start.toDateString() !== new Date().toDateString() ? ` · ${proximo.start.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" })}` : ""}</span>
            <span>com {proximo.profissional}</span>
          </a>
        ) : null}
      >
        {tipo !== "produtos" && <a href="?novo=1#novo" className="btn-claro">＋ Marcar {termos.servico.toLowerCase()}</a>}
        {tipo !== "servicos" && <Link href="/pedidos" className={tipo === "produtos" ? "btn-claro" : "btn-vidro"}>＋ Nova entrega ou retirada</Link>}
        {tipo !== "produtos" && <a href="?bloqueio=1#bloqueio" className="btn-vidro">Bloquear período</a>}
        <a href="#link-cliente" className="btn-vidro">Link para o cliente</a>
      </Palco>
      <Guia
        id="calendario"
        titulo={"O que aparece neste calendário"}
        texto={"Os horários marcados pela equipe e pelo robô no WhatsApp. O robô só oferece vagas dentro do horário que você definir."}
        passos={[{ titulo: "Defina o horário", texto: "Dias e horários de atendimento, um por um." }, { titulo: "Cadastre quem atende", texto: "Cada pessoa tem a sua agenda e cor." }, { titulo: "Acompanhe", texto: "O que o robô marcar entra aqui sozinho." }]}
      />

      {/* Sem o dono na agenda o robô não marca com ele: o quadro sobe para o topo até ele entrar. */}
      {souDono && !donoNaAgenda && cartaoEquipe}

      <SemanaAgenda tipo={tipo} ver={ver} pessoa={pessoa} soProf={veEquipe ? null : meuId} profissionais={profissionais ?? []} agora={now.getTime()} />

      {souDono && <LinkAgenda podeLigar />}
      {tipo !== "produtos" && <ListaEspera contatos={contatos ?? []} profissionais={(profissionais ?? []).map((p) => ({ id: p.id, nome: p.nome }))} />}

      <GoogleAgendaAtalho aviso={google} />

      {souDono && (
        <HorarioAgendaCard
          horarios={horarioInicial(tenantPlano)}
          salvo={Boolean(tenantPlano?.horarios_semana)}
          endereco={enderecoSalvo?.endereco ?? ""}
          cidade={enderecoSalvo?.cidade ?? ""}
          enderecoNaBase={false}
        />
      )}

      {souDono && donoNaAgenda && cartaoEquipe}

      <details id="novo" open={novo === "1"} className="card group mb-4 scroll-mt-20">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
          <span className="text-[13.5px] font-extrabold">Novo agendamento manual</span>
          <span className="btn btn-primary btn-sm pointer-events-none group-open:hidden">Novo agendamento</span>
          <span className="hidden text-[12.5px] font-semibold text-ink-soft group-open:inline">Fechar</span>
        </summary>
        <div className="border-t border-border px-4 py-4">
        <form action={criarAgendamento} className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="contact_id" className="!mb-1">
              Cliente
            </label>
            <select
              id="contact_id"
              name="contact_id"
              required
              className="select w-[150px]"
            >
              <option value="">Selecione…</option>
              {(contatos ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="professional_id" className="!mb-1">
              Profissional
            </label>
            <select
              id="professional_id"
              name="professional_id"
              required
              className="select w-[130px]"
            >
              <option value="">Selecione…</option>
              {(profissionais ?? []).filter((p) => mexeEquipe || p.id === meuId).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="servico" className="!mb-1">
              Serviço
            </label>
            <input
              id="servico"
              name="servico"
              placeholder="Ex: corte e barba"
              className="input w-[150px]"
            />
          </div>
          <div>
            <label htmlFor="duracao_minutos" className="!mb-1">
              Duração (min)
            </label>
            <input
              id="duracao_minutos"
              name="duracao_minutos"
              type="number"
              min={5}
              step={5}
              defaultValue={30}
              className="input w-[90px]"
            />
          </div>
          <div>
            <label htmlFor="data_hora" className="!mb-1">
              Data e hora
            </label>
            <input
              id="data_hora"
              name="data_hora"
              type="datetime-local"
              required
              className="input"
            />
          </div>
          <button type="submit" className="btn btn-primary btn-md">
            Agendar
          </button>
        </form>
        </div>
      </details>

      {tipo !== "produtos" && (
        <details id="bloqueio" open={bloqueio === "1"} className="card group mb-4 scroll-mt-20">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
            <span className="text-[13.5px] font-extrabold">Bloquear período <span className="font-semibold text-ink-soft">· férias, recesso, folga</span></span>
            <span className="btn btn-secondary btn-sm pointer-events-none group-open:hidden">Bloquear</span>
            <span className="hidden text-[12.5px] font-semibold text-ink-soft group-open:inline">Fechar</span>
          </summary>
          <div className="border-t border-border px-4 py-4">
            <p className="mb-3 text-[12.5px] text-ink-soft">
              Nesses dias o robô e o link de agendamento não oferecem horário, e o robô avisa o cliente que {termos.profissional.toLowerCase()} não estará disponível, oferecendo a primeira data depois da volta.
            </p>
            <BloqueioForm
              profissionais={(profissionais ?? []).filter((p) => souDono || mexeEquipe || p.id === meuId).map((p) => ({ id: p.id, nome: p.nome }))}
              podeNegocioTodo={souDono}
              euId={escopo?.professionalId ?? null}
            />
            <BloqueiosLista itens={itensBloqueio} />
          </div>
        </details>
      )}

      <CalendarView key={pessoa ?? "todos"} pessoaInicial={(profissionais ?? []).some((p) => p.id === pessoa) ? pessoa : null} soDe={mexeEquipe ? null : meuId} eventos={[...eventos, ...doGoogle, ...doBloqueio]} profissionais={profissionais ?? []} termos={{ profissional: termos.profissional, servico: termos.servico }} />
    </div>
  );
}

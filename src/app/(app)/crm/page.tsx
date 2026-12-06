import FunilNome from "./funil-nome";
import EmptyState from "@/components/empty-state";
import PageHeader from "@/components/page-header";
import SubAbas from "@/components/sub-abas";
import { Users } from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { carregarTermos } from "@/lib/termos-servidor";
import { criarContato, confirmarContatoHistorico, ignorarContatoHistorico } from "./actions";
import CrmBoard from "./board";
import StageManager from "./stage-manager";
import { filtroContatosDoProfissional } from "@/lib/escopo-profissional";
import TarefasLista, { type TarefaLinhaDados } from "./tarefas-lista";
import { fimDaSemana, fimDoMes, hojeSP } from "@/lib/crm-tarefas";
import { pode } from "@/lib/permissoes";

const MESES = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

function diasAteProximoAniversario(dataNascimento: string, hoje: Date) {
  const [, mes, dia] = dataNascimento.split("-").map(Number);
  let proximo = new Date(hoje.getFullYear(), mes - 1, dia);
  proximo.setHours(0, 0, 0, 0);
  const hojeSemHora = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  if (proximo < hojeSemHora) {
    proximo = new Date(hoje.getFullYear() + 1, mes - 1, dia);
  }
  const diffMs = proximo.getTime() - hojeSemHora.getTime();
  return { dias: Math.round(diffMs / 86_400_000), data: proximo, mes: mes - 1, dia };
}

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const supabase = await createClient();
  const termos = await carregarTermos(supabase);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = user
    ? await supabase
        .from("users")
        .select("role, permissoes, professional_id")
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };
  const souDono = pode(perfil, "clientes"); // configura o funil e revisa o histórico
  const veTodos = pode(perfil, "equipe", "ver");
  const { data: cfgEmpresa } = await supabase.from("bot_settings").select("usa_empresa").maybeSingle();
  const usaEmpresa = Boolean(cfgEmpresa?.usa_empresa);
  const { data: tenantFunil } = await supabase.from("tenants").select("funil_nome").maybeSingle();
  const funilNome = (tenantFunil?.funil_nome as string | null | undefined) ?? null;
  // Duas telas: Funil e Tarefas. A revisão do histórico do WhatsApp (só do administrador) é aberta
  // pelo aviso que aparece no Funil quando há sugestões esperando, e não ocupa uma aba fixa.
  const aba = view === "tarefas" || view === "dashboard" ? "tarefas" : view === "historico" && souDono ? "historico" : "funil";
  const hoje = hojeSP();
  const fimSemana = fimDaSemana(hoje);
  const fimMes = fimDoMes(hoje);

  // Profissional: base própria (contatos que cadastrou + os que já atendeu na agenda).
  const semCadastroProfissional = !veTodos && !perfil?.professional_id;
  const filtroBase =
    !veTodos && perfil?.professional_id
      ? await filtroContatosDoProfissional(supabase, perfil.professional_id)
      : null;
  let consultaContatos = supabase
    .from("contacts")
    .select(
      "id, nome, empresa, telefone, tags, status_funil, email, data_nascimento, estado_civil, como_conheceu, created_at, favorito, venda_confirmar_em",
    )
    .order("created_at", { ascending: false });
  if (!veTodos) {
    consultaContatos = filtroBase
      ? consultaContatos.or(filtroBase)
      : consultaContatos.eq("id", "00000000-0000-0000-0000-000000000000");
  }

  const [{ data: estagios }, { data: contatos }, { data: historicoPendente }, { data: tarefasBrutas }] = await Promise.all([
    supabase
      .from("funnel_stages")
      .select("id, key, label, posicao")
      .order("posicao", { ascending: true }),
    consultaContatos,
    souDono
      ? supabase
          .from("whatsapp_historico_contatos")
          .select("id, telefone, nome_sugerido, resumo, classificacao_sugerida, total_mensagens, ultima_mensagem_em")
          .eq("confirmado", false)
          .not("resumo", "is", null)
          .order("ultima_mensagem_em", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    // A RLS limita: administrador vê tudo; usuário vê só o que ele criou.
    supabase
      .from("crm_tarefas")
      .select("id, tipo, titulo, data, status, contacts(nome, telefone)")
      .order("data", { ascending: true })
      .limit(500),
  ]);

  const tarefas: TarefaLinhaDados[] = (tarefasBrutas ?? []).map((x) => {
    const c = x.contacts as unknown as { nome: string; telefone: string } | null;
    return {
      id: x.id as string,
      tipo: x.tipo as "tarefa" | "lembrete",
      titulo: x.titulo as string,
      data: x.data as string,
      status: x.status as "pendente" | "concluida",
      nome: c?.nome ?? "Cliente",
      telefone: c?.telefone ?? "",
    };
  });
  const pendentes = tarefas.filter((x) => x.status === "pendente");
  const nAtrasadas = pendentes.filter((x) => x.data < hoje).length;
  const nHoje = pendentes.filter((x) => x.data === hoje).length;
  const nSemana = pendentes.filter((x) => x.data >= hoje && x.data <= fimSemana).length;
  const nMes = pendentes.filter((x) => x.data >= hoje && x.data <= fimMes).length;

  // Quando cada contato entrou na fase atual: a última mudança de fase registrada no histórico.
  const { data: mudancas } = await supabase
    .from("contact_notes")
    .select("contact_id, created_at")
    .eq("tipo", "mudanca_estagio")
    .order("created_at", { ascending: false })
    .limit(5000);
  const movidoEm = new Map<string, string>();
  for (const m of mudancas ?? []) {
    if (!movidoEm.has(m.contact_id as string)) movidoEm.set(m.contact_id as string, m.created_at as string);
  }

  const listaEstagios = estagios ?? [];
  const listaContatos = (contatos ?? []).map((c) => ({ ...c, movido_em: movidoEm.get(c.id as string) ?? null }));
  const listaHistoricoPendente = historicoPendente ?? [];

  return (
    <div>
      {souDono && <SubAbas rotulo="Áreas de clientes" abas={[{ href: "/clientes", rotulo: "Lista" }, { href: "/crm", rotulo: "Funil" }, { href: "/tarefas", rotulo: "Oportunidades" }, { href: "/clientes/etiquetas", rotulo: "Etiquetas" }, { href: "/clientes/listas", rotulo: "Listas" }]} ativa="/crm" />}
      <PageHeader icon={Users} title={<span className="inline-flex flex-wrap items-center gap-2"><FunilNome nome={funilNome} padrao={`Funil de ${termos.clientes.toLowerCase()}`} editavel={souDono && aba === "funil"} />{souDono && aba === "funil" && <StageManager estagios={listaEstagios} />}</span>} subtitle={<>{souDono ? `Funil de ${termos.clientes.toLowerCase()}` : "Seus contatos"} — {listaContatos.length}{" "} {listaContatos.length === 1 ? "contato" : "contatos"} no total.</>} actions={<><div className="flex items-center gap-2">
          {aba === "funil" && !semCadastroProfissional && (
            <details className="relative">
              <summary className="btn shrink-0 cursor-pointer list-none whitespace-nowrap bg-ink px-4 py-2 text-[13px] text-white">+ Novo contato</summary>
              <form action={criarContato} className="card absolute right-0 top-11 z-30 flex w-[min(92vw,300px)] flex-col gap-2 p-4 shadow-[0_24px_48px_-16px_rgba(20,18,27,0.35)]">
                <p className="text-[13px] font-extrabold">Novo contato</p>
                <input name="nome" placeholder="Nome do cliente" required aria-label="Nome do cliente" className="input w-full" />
                <input name="telefone" placeholder="Telefone (WhatsApp)" required aria-label="Telefone" className="input w-full" />
                <button type="submit" className="btn btn-primary btn-md justify-center">Salvar contato</button>
              </form>
            </details>
          )}
        </div></>} />

      <div className="mb-4 flex gap-1 border-b border-border">
        <Link
          href="/crm"
          className={`px-3.5 py-2 text-[13px] font-bold ${aba === "funil" ? "border-b-2 border-ink text-ink" : "text-ink-faint"}`}
        >
          Funil
        </Link>
        <Link
          href="/crm?view=tarefas"
          className={`flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-bold ${aba === "tarefas" ? "border-b-2 border-ink text-ink" : "text-ink-faint"}`}
        >
          Tarefas
          {nHoje + nAtrasadas > 0 && (
            <span className="rounded-full bg-coral px-1.5 py-0.5 text-[10.5px] font-extrabold text-white">{nHoje + nAtrasadas}</span>
          )}
        </Link>
      </div>

      {aba === "funil" && souDono && listaHistoricoPendente.length > 0 && (
        <Link
          href="/crm?view=historico"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-purple/30 bg-purple/5 px-4 py-3 text-[13px] font-semibold text-purple"
        >
          <span>
            A IA leu conversas antigas do seu WhatsApp e encontrou {listaHistoricoPendente.length}{" "}
            {listaHistoricoPendente.length === 1 ? "pessoa que parece ter sido cliente" : "pessoas que parecem ter sido clientes"}. Confirme quem entra no funil.
          </span>
          <span aria-hidden>Revisar →</span>
        </Link>
      )}

      {semCadastroProfissional && (
        <div className="mb-4 rounded-[12px] border border-amber/30 bg-[#fdf0dc] px-4 py-3 text-[13px] font-semibold text-[#7a4a00]">
          Seu acesso ainda não está ligado a um cadastro de profissional, então o CRM fica sem contatos por enquanto.
          Peça ao administrador para ligar o seu acesso (Calendário → Profissionais da equipe).
        </div>
      )}

      {aba === "funil" && (
        // A chave refaz o quadro quando entra ou sai contato (o quadro guarda a própria cópia da lista).
        <CrmBoard
          key={`${listaContatos.length}-${listaContatos[0]?.id ?? ""}-${listaContatos.filter((c) => c.venda_confirmar_em).length}`}
          estagios={listaEstagios}
          contatosIniciais={usaEmpresa ? listaContatos : listaContatos.map((c) => ({ ...c, empresa: null }))}
          usaEmpresa={usaEmpresa}
        />
      )}
      {aba === "tarefas" && (
        <div>
          <div className="mb-5 grid grid-cols-2 gap-3.5 md:grid-cols-4">
            <div className={`card px-5 py-4 ${nAtrasadas > 0 ? "border-coral/40" : ""}`}>
              <p className="mb-2 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">Atrasadas</p>
              <p className={`font-display text-[26px] font-extrabold ${nAtrasadas > 0 ? "text-coral" : ""}`}>{nAtrasadas}</p>
            </div>
            <div className="card border-purple/35 px-5 py-4">
              <p className="mb-2 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">Hoje</p>
              <p className="font-display text-[26px] font-extrabold text-purple">{nHoje}</p>
            </div>
            <div className="card px-5 py-4">
              <p className="mb-2 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">Esta semana</p>
              <p className="font-display text-[26px] font-extrabold">{nSemana}</p>
            </div>
            <div className="card px-5 py-4">
              <p className="mb-2 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">Este mês</p>
              <p className="font-display text-[26px] font-extrabold">{nMes}</p>
            </div>
          </div>

          <p className="mb-4 text-[12.5px] text-ink-soft">
            Para criar uma tarefa ou lembrete, abra o cartão do cliente no Funil. No dia marcado, o aviso aparece no topo do sistema.
          </p>

          <TarefasLista itens={tarefas} hoje={hoje} fimSemana={fimSemana} fimMes={fimMes} />

          <h2 className="mb-3 mt-8 text-[15px] font-extrabold">Resumo do funil</h2>
          <CrmDashboard estagios={listaEstagios} contatos={listaContatos} />
        </div>
      )}
      {aba === "historico" && (
        <div>
          <Link href="/crm" className="mb-3 inline-block text-[12.5px] font-semibold text-ink-soft hover:text-ink">
            ← Voltar ao funil
          </Link>
          <HistoricoWhatsAppReview itens={listaHistoricoPendente} />
        </div>
      )}
    </div>
  );
}

const CLASSIFICACAO_LABEL: Record<string, { texto: string; cor: string }> = {
  cliente: { texto: "Parece cliente", cor: "text-teal bg-teal/10" },
  apenas_conversou: { texto: "Só conversou", cor: "text-ink-faint bg-surface-soft" },
  indefinido: { texto: "Não deu pra saber", cor: "text-purple bg-purple/10" },
};

function HistoricoWhatsAppReview({
  itens,
}: {
  itens: {
    id: string;
    telefone: string;
    nome_sugerido: string | null;
    resumo: string | null;
    classificacao_sugerida: string | null;
    total_mensagens: number;
    ultima_mensagem_em: string | null;
  }[];
}) {
  if (itens.length === 0) {
    return (
      <div className="card">
          <EmptyState icon={Users} title="Nenhum contato no funil" text={"Sem sugestões pendentes — o histórico do WhatsApp conectado (se houver) já foi revisado, ou ainda está sendo processado."} />
        </div>
    );
  }

  return (
    <div>
      <p className="mb-4 text-[12.5px] text-ink-soft">
        A IA leu as conversas antigas do WhatsApp Business conectado e
        sugere quem parece já ter sido cliente. Nada aqui vira contato de
        verdade até você confirmar.
      </p>
      <div className="flex flex-col gap-3">
        {itens.map((item) => {
          const classificacao =
            CLASSIFICACAO_LABEL[item.classificacao_sugerida ?? "indefinido"] ??
            CLASSIFICACAO_LABEL.indefinido;
          return (
            <div key={item.id} className="card px-5 py-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[14px] font-bold">
                    {item.nome_sugerido?.trim() || item.telefone}
                  </p>
                  <p className="text-[12px] text-ink-faint">
                    {item.telefone} · {item.total_mensagens}{" "}
                    {item.total_mensagens === 1 ? "mensagem" : "mensagens"}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${classificacao.cor}`}
                >
                  {classificacao.texto}
                </span>
              </div>
              <p className="mb-3 text-[13px] leading-relaxed text-ink">{item.resumo}</p>
              <div className="flex gap-2">
                <form action={confirmarContatoHistorico}>
                  <input type="hidden" name="historico_id" value={item.id} />
                  <button
                    type="submit"
                    className="btn bg-teal px-3.5 py-2 text-[12.5px] text-white"
                  >
                    Confirmar como cliente
                  </button>
                </form>
                <form action={ignorarContatoHistorico}>
                  <input type="hidden" name="historico_id" value={item.id} />
                  <button
                    type="submit"
                    className="btn border border-border bg-surface px-3.5 py-2 text-[12.5px] text-ink-soft"
                  >
                    Não é cliente
                  </button>
                </form>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CrmDashboard({
  estagios,
  contatos,
}: {
  estagios: { key: string; label: string; posicao: number }[];
  contatos: {
    status_funil: string;
    data_nascimento: string | null;
    como_conheceu: string | null;
    nome: string;
  }[];
}) {
  const total = contatos.length;
  const porEstagio = estagios.map((e) => ({
    ...e,
    total: contatos.filter((c) => c.status_funil === e.key).length,
  }));
  const maiorPosicao = Math.max(0, ...estagios.map((e) => e.posicao));
  const ultimaFase = estagios.find((e) => e.posicao === maiorPosicao);
  const fechados = ultimaFase
    ? contatos.filter((c) => c.status_funil === ultimaFase.key).length
    : 0;
  const taxaConversao = total > 0 ? Math.round((fechados / total) * 100) : 0;

  const hoje = new Date();
  const aniversariantes = contatos
    .filter((c) => !!c.data_nascimento)
    .map((c) => ({
      nome: c.nome,
      ...diasAteProximoAniversario(c.data_nascimento as string, hoje),
    }))
    .filter((a) => a.dias <= 30)
    .sort((a, b) => a.dias - b.dias);

  const origens = new Map<string, number>();
  for (const c of contatos) {
    const chave = c.como_conheceu?.trim() || "Não informado";
    origens.set(chave, (origens.get(chave) ?? 0) + 1);
  }
  const origensOrdenadas = [...origens.entries()].sort((a, b) => b[1] - a[1]);
  const maiorOrigem = Math.max(1, ...origensOrdenadas.map(([, v]) => v));

  return (
    <div>
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <div className="card px-5 py-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
            Contatos no funil
          </p>
          <p className="font-display text-[26px] font-extrabold">{total}</p>
        </div>
        <div className="card border-purple/35 px-5 py-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
            Taxa de conversão
          </p>
          <p className="font-display text-[26px] font-extrabold text-purple">
            {taxaConversao}%
          </p>
        </div>
        <div className="card px-5 py-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
            {ultimaFase?.label ?? "Última fase"}
          </p>
          <p className="font-display text-[26px] font-extrabold">{fechados}</p>
        </div>
        <div className="card border-teal/35 px-5 py-4">
          <p className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
            Aniversários em 30 dias
          </p>
          <p className="font-display text-[26px] font-extrabold text-teal">
            {aniversariantes.length}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3.5 md:grid-cols-2">
        <div className="card px-5 py-4">
          <p className="mb-4 text-[14px] font-bold">Funil por fase</p>
          {total === 0 ? (
            <p className="text-[12.5px] text-ink-faint">
              Sem contatos cadastrados ainda.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {porEstagio.map((e) => (
                <div key={e.key}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold">{e.label}</span>
                    <span className="text-ink-faint">{e.total}</span>
                  </div>
                  <div className="h-[9px] w-full overflow-hidden rounded-full bg-surface-soft">
                    <div
                      className="h-full rounded-full bg-purple"
                      style={{
                        width: `${total > 0 ? Math.round((e.total / total) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card px-5 py-4">
          <p className="mb-4 text-[14px] font-bold">Como os clientes conheceram</p>
          {origensOrdenadas.length === 0 ? (
            <p className="text-[12.5px] text-ink-faint">Ainda sem dados.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {origensOrdenadas.map(([origem, qtd]) => (
                <div key={origem}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold">{origem}</span>
                    <span className="text-ink-faint">{qtd}</span>
                  </div>
                  <div className="h-[9px] w-full overflow-hidden rounded-full bg-surface-soft">
                    <div
                      className="h-full rounded-full bg-teal"
                      style={{ width: `${Math.round((qtd / maiorOrigem) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card mt-3.5 px-5 py-4">
        <p className="mb-1 text-[14px] font-bold">Próximos aniversários</p>
        <p className="mb-4 text-[12px] text-ink-faint">
          Base pronta pra disparo automático de mensagem de aniversário.
        </p>
        {aniversariantes.length === 0 ? (
          <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">
            Nenhum aniversário nos próximos 30 dias — ou o campo ainda não foi
            preenchido nos cadastros.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {aniversariantes.map((a) => (
              <li
                key={`${a.nome}-${a.data.toISOString()}`}
                className="flex items-center justify-between rounded-[10px] border border-border px-4 py-3 text-[13.5px]"
              >
                <span className="font-semibold">{a.nome}</span>
                <span className="text-ink-soft">
                  {a.dias === 0
                    ? "Hoje"
                    : `${String(a.dia).padStart(2, "0")} ${MESES[a.mes]} · em ${a.dias}d`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

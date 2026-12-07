"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowLeft, BarChart3, Bot, Check, ChevronDown, Clock, EllipsisVertical, MessagesSquare, Pin, Search, UserRound, X } from "lucide-react";
import { lerRecebida } from "@/lib/midia-recebida";
import Menu from "./menu";
import ListaContatos from "./contatos";
import { assumirConversa, restaurarBot } from "../actions";
import { alternar, useMarcas } from "./marcas";

export type InboxItem = {
  id: string;
  nome: string;
  telefone: string | null;
  status: "bot" | "humano" | "encerrada";
  sac: boolean;
  previa: string | null;
  autor: "contato" | "bot" | "humano" | null;
  quando: string; // ISO da última atividade
  janelaAte: string | null; // ISO: última msg do cliente + 24h
  atribuidoA: string | null;
  atribuidoNome: string | null;
  /** mensagens do cliente depois da última resposta */
  semResposta: number;
  /** estrela, "só humano" ou silêncio: passar ao robô tira a marca */
  soHumano: boolean;
};

type Filtro = "todas" | "naolidas" | "humano" | "comvoce" | "minhas" | "bot" | "encerrada" | "contatos";

/** Cliente (ou robô pedindo ajuda) falou por último: a bola está com a equipe. */
const precisaDeVoce = (i: { status: string; autor: string | null }) => i.status === "humano" && i.autor !== "humano";
/** A equipe já respondeu (app ou celular) e espera o cliente: sem alarme. */
const comVoceAguardando = (i: { status: string; autor: string | null }) => i.status === "humano" && i.autor === "humano";

const EXPLICA: Record<string, string> = {
  humano: "Precisam de você: o cliente mandou a última mensagem (ou o robô pediu ajuda) e ninguém da equipe respondeu ainda. É o que conta no aviso vermelho do topo.",
  comvoce: "Aguardando cliente: você ou a equipe já respondeu (pelo app ou pelo celular) e a conversa espera o cliente. Não gera alarme. Se o cliente responder, volta para “Precisam de você”.",
};

const FUSO = "America/Sao_Paulo";
const dia = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });

/** "[vídeo] legenda" vira "🎥 Vídeo: legenda". */
function resumoDaPrevia(texto: string) {
  if (MIDIA[texto]) return MIDIA[texto];
  const r = lerRecebida(texto);
  return r ? `${MIDIA[`[${r.tipo}]`]}: ${r.legenda}` : texto;
}

/** Hora no mesmo padrão da lista do WhatsApp: hora de hoje, "Ontem", dia da semana ou data. */
function quandoCurto(iso: string, agora: number) {
  const d = new Date(iso);
  if (dia(d) === dia(new Date(agora))) return d.toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
  if (dia(d) === dia(new Date(agora - 86400000))) return "Ontem";
  if (agora - d.getTime() < 6 * 86400000) return d.toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "long" });
  return dia(d);
}

/** Aviso da janela de 24 h: só aparece quando está acabando ou já fechou. */
function janela(item: InboxItem, agora: number) {
  if (item.status === "encerrada" || !item.janelaAte) return null;
  const ms = new Date(item.janelaAte).getTime() - agora;
  if (ms <= 0) return "Janela fechada";
  if (ms >= 3 * 3600000) return null;
  const h = Math.floor(ms / 3600000);
  return h > 0 ? `${h} h restantes` : `${Math.max(1, Math.floor(ms / 60000))} min restantes`;
}

const AUTOR_PREFIXO = { contato: "", bot: "Robô: ", humano: "" } as const;
const MIDIA: Record<string, string> = { "[imagem]": "📷 Foto", "[áudio]": "🎤 Áudio", "[vídeo]": "🎥 Vídeo", "[documento]": "📄 Documento", "[figurinha]": "Figurinha" };

export default function InboxShell({
  items,
  meuId,
  children,
}: {
  items: InboxItem[];
  meuId: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const selecionada = pathname.startsWith("/conversas/") ? pathname.split("/")[2] : null;

  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [q, setQ] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const { marcas, mudar } = useMarcas();

  useEffect(() => {
    const t0 = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, []);

  // A conversa aberta conta como lida.
  const aberta = items.find((i) => i.id === selecionada);
  const abertaQuando = aberta?.quando;
  useEffect(() => {
    if (!selecionada || !abertaQuando) return;
    mudar((m) => ({ ...m, vistas: { ...m.vistas, [selecionada]: abertaQuando } }));
  }, [selecionada, abertaQuando, mudar]);
  // Abrir a conversa tira a marca manual de "não lida".
  useEffect(() => {
    if (selecionada) mudar((m) => ({ ...m, naoLidas: m.naoLidas.filter((x) => x !== selecionada) }));
  }, [selecionada, mudar]);

  const lista = useMemo(
    () =>
      items.map((i) => {
        const marcada = marcas.naoLidas.includes(i.id);
        const visto = marcas.vistas[i.id];
        const pendentes = i.id !== selecionada && i.status !== "encerrada" && (!visto || visto < i.quando) ? i.semResposta : 0;
        return { ...i, fixada: marcas.fixadas.includes(i.id), pendentes, marcada, naoLida: marcada || pendentes > 0 };
      }),
    [items, marcas, selecionada],
  );

  const contagem = {
    naolidas: lista.filter((i) => i.naoLida).length,
    humano: lista.filter(precisaDeVoce).length,
    comvoce: lista.filter(comVoceAguardando).length,
  };

  const n = q.trim().toLowerCase();
  const visiveis = lista
    .filter((i) => {
      if (filtro === "naolidas" && !i.naoLida) return false;
      if (filtro === "minhas" && (!meuId || i.atribuidoA !== meuId || i.status === "encerrada")) return false;
      if (filtro === "humano" && !precisaDeVoce(i)) return false;
      if (filtro === "comvoce" && !comVoceAguardando(i)) return false;
      if ((filtro === "bot" || filtro === "encerrada") && i.status !== filtro) return false;
      if (!n) return true;
      return `${i.nome} ${i.telefone ?? ""} ${i.previa ?? ""}`.toLowerCase().includes(n);
    })
    .sort((a, b) => Number(b.fixada) - Number(a.fixada) || b.quando.localeCompare(a.quando));

  const FILTROS: { id: Filtro; label: string; n?: number }[] = [
    { id: "todas", label: "Tudo" },
    { id: "contatos", label: "Contatos" },
    { id: "naolidas", label: "Não lidas", n: contagem.naolidas },
    { id: "humano", label: "Precisam de você", n: contagem.humano },
    { id: "comvoce", label: "Aguardando cliente", n: contagem.comvoce },
    { id: "minhas", label: "Minhas" },
    { id: "bot", label: "Com o robô" },
    { id: "encerrada", label: "Encerradas" },
  ];

  return (
    <div className="wa flex min-h-0 flex-1 overflow-hidden">
      {/* ---- lista ---- */}
      <section
        aria-label="Conversas"
        className={`wa-lista ${selecionada ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r md:w-[340px] xl:w-[420px]`}
      >
        <div className="flex h-[59px] shrink-0 items-center justify-between pl-5 pr-3">
          <h1 className="text-[22px] font-bold">Caixa de atendimento</h1>
          <Menu rotulo="Mais opções" botao={<EllipsisVertical size={20} />}>
            <button type="button" onClick={() => mudar((m) => ({ ...m, naoLidas: [], vistas: { ...m.vistas, ...Object.fromEntries(items.map((i) => [i.id, i.quando])) } }))}>
              <Check size={17} /> Marcar todas como lidas
            </button>
            <Link href="/conversas/monitor">
              <Activity size={17} /> Monitor
            </Link>
            <Link href="/relatorios?aba=robo">
              <BarChart3 size={17} /> Desempenho
            </Link>
          </Menu>
        </div>

        <div className="shrink-0 px-3 pb-2">
          <div className="wa-busca flex h-[40px] items-center gap-3 px-4">
            {q ? (
              <button type="button" aria-label="Limpar pesquisa" onClick={() => setQ("")}>
                <ArrowLeft size={17} className="text-[var(--wa-acao)]" />
              </button>
            ) : (
              <Search size={17} className="text-[var(--wa-fraco)]" />
            )}
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQ("")}
              placeholder="Pesquisar nome ou telefone"
              aria-label="Pesquisar nas conversas"
              className="flex-1"
            />
            {q && (
              <button type="button" aria-label="Apagar texto" onClick={() => setQ("")}>
                <X size={16} className="text-[var(--wa-fraco)]" />
              </button>
            )}
          </div>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]" role="group" aria-label="Filtros das conversas">
            {FILTROS.map((f) => (
              <button key={f.id} type="button" className="wa-chip shrink-0 whitespace-nowrap" title={EXPLICA[f.id]} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
                {f.label}
                {f.n ? ` ${f.n}` : ""}
              </button>
            ))}
          </div>
          {EXPLICA[filtro] && <p className="mt-2 rounded-lg bg-[var(--wa-fundo-chip,rgba(0,0,0,.05))] px-3 py-2 text-[12.5px] leading-snug text-[var(--wa-fraco)]">{EXPLICA[filtro]}</p>}
        </div>

        {filtro === "contatos" ? (
          <ListaContatos busca={n} aoAbrir={() => { setFiltro("todas"); setQ(""); }} />
        ) : (
        <ul className="flex-1 overflow-y-auto">
          {visiveis.length === 0 && (
            <li className="px-6 py-14 text-center text-[14px] text-[var(--wa-fraco)]">
              {items.length === 0
                ? "Nenhuma conversa ainda. Assim que o WhatsApp estiver conectado, elas aparecem aqui."
                : "Nenhuma conversa encontrada."}
              <button type="button" onClick={() => setFiltro("contatos")} className="mt-3 block w-full font-semibold text-[var(--wa-acao)]">
                {n ? "Procurar em Contatos" : "Ver contatos"}
              </button>
            </li>
          )}
          {visiveis.map((i) => {
            const j = now ? janela(i, now) : null;
            return (
              <li key={i.id} className="wa-item group" data-ativa={selecionada === i.id}>
                <Link href={`/conversas/${i.id}`} aria-current={selecionada === i.id ? "page" : undefined} className="flex h-[76px] items-center pl-3">
                  <span className="wa-avatar mr-3 h-[49px] w-[49px] text-[17px]" aria-hidden="true">
                    {i.nome.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="flex h-full min-w-0 flex-1 flex-col justify-center border-b border-[var(--wa-linha)] pr-4">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[16.5px] leading-[21px]">{i.nome}</span>
                      <span className={`shrink-0 text-[12px] ${i.naoLida ? "font-semibold text-[var(--wa-acao)]" : "text-[var(--wa-fraco)]"}`} suppressHydrationWarning>
                        {now ? quandoCurto(i.quando, now) : ""}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[14px] leading-[20px] text-[var(--wa-fraco)]">
                      {i.autor === "humano" && <Check size={15} className="shrink-0" aria-label="Enviada pela equipe" />}
                      {i.autor === "bot" && <Bot size={15} className="shrink-0" aria-hidden="true" />}
                      <span className={`min-w-0 flex-1 truncate ${i.naoLida ? "font-semibold text-[var(--wa-texto)]" : ""}`}>
                        {i.previa ? `${i.autor ? AUTOR_PREFIXO[i.autor] : ""}${resumoDaPrevia(i.previa)}` : "Sem mensagens ainda."}
                      </span>
                      {i.fixada && <Pin size={15} className="shrink-0 rotate-45" aria-label="Conversa fixada" />}
                      {i.naoLida && <span className="wa-contador" aria-label="Não lida">{i.pendentes || ""}</span>}
                      <span className={`w-0 shrink-0 transition-[width] ${i.status === "humano" && !i.soHumano ? "group-hover:w-14 group-focus-within:w-14" : "group-hover:w-6 group-focus-within:w-6"}`} />
                    </span>
                    {(i.status === "humano" || i.sac || i.atribuidoNome || j) && i.status !== "encerrada" && (
                      <span className="mt-0.5 flex gap-1 overflow-hidden">
                        {precisaDeVoce(i) && <span className="wa-etiqueta" data-tom="perigo" title={EXPLICA.humano}><UserRound size={11} className="mr-1 inline" />Precisa de você</span>}
                        {comVoceAguardando(i) && <span className="wa-etiqueta" title={EXPLICA.comvoce}><Clock size={11} className="mr-1 inline" />Aguardando cliente</span>}
                        {i.sac && <span className="wa-etiqueta" data-tom="alerta">SAC</span>}
                        {i.atribuidoNome && <span className="wa-etiqueta">{i.atribuidoA === meuId ? "Você" : i.atribuidoNome}</span>}
                        {j && <span className="wa-etiqueta" data-tom="alerta" title="Janela de 24 h do WhatsApp: depois dela só é possível enviar modelos aprovados"><Clock size={11} className="mr-1 inline" />{j}</span>}
                      </span>
                    )}
                  </span>
                </Link>
                <div className="absolute bottom-3 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                  {i.status === "humano" && !i.soHumano && (
                    <form action={restaurarBot}>
                      <input type="hidden" name="conversation_id" value={i.id} />
                      <button type="submit" title="Passar para o robô" aria-label={`Passar ${i.nome} para o robô`} className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--wa-acao)] text-white">
                        <Bot size={16} />
                      </button>
                    </form>
                  )}
                  <Menu rotulo={`Opções de ${i.nome}`} botao={<ChevronDown size={19} />} className="flex h-6 w-6 items-center justify-center text-[var(--wa-fraco)]">
                    <button type="button" onClick={() => mudar((m) => ({ ...m, fixadas: alternar(m.fixadas, i.id) }))}>
                      <Pin size={17} /> {i.fixada ? "Desafixar conversa" : "Fixar conversa"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        mudar((m) =>
                          i.naoLida
                            ? { ...m, naoLidas: m.naoLidas.filter((x) => x !== i.id), vistas: { ...m.vistas, [i.id]: i.quando } }
                            : { ...m, naoLidas: [...m.naoLidas, i.id] },
                        )
                      }
                    >
                      <Check size={17} /> {i.naoLida ? "Marcar como lida" : "Marcar como não lida"}
                    </button>
                    {i.status !== "encerrada" && (
                      <form action={i.status === "humano" ? restaurarBot : assumirConversa}>
                        <input type="hidden" name="conversation_id" value={i.id} />
                        <button type="submit">
                          {i.status === "humano" ? <Bot size={17} /> : <UserRound size={17} />}
                          {i.status === "bot" ? "Eu atendo" : i.soHumano ? "Passar ao robô (tira o só você)" : "Passar para o robô"}
                        </button>
                      </form>
                    )}
                  </Menu>
                </div>
              </li>
            );
          })}
        </ul>
        )}
      </section>

      {/* ---- conversa aberta ---- */}
      <section className={`${selecionada ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>{children}</section>
    </div>
  );
}

export function InboxVazio() {
  return (
    <div className="wa-topo flex h-full flex-col items-center justify-center px-8 text-center">
      <span className="wa-avatar mb-5 h-24 w-24">
        <MessagesSquare size={42} strokeWidth={1.4} />
      </span>
      <p className="text-[28px] font-light">ivva Atendimento</p>
      <p className="mt-3 max-w-[440px] text-[14px] leading-5 text-[var(--wa-fraco)]">
        Escolha uma conversa na lista para ver o histórico, acompanhar o robô ou assumir o atendimento.
      </p>
    </div>
  );
}

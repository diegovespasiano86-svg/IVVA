"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  adicionarNota,
  atualizarContato,
  alternarTarefaCrm,
  buscarHistorico,
  criarTarefaCrm,
  excluirTarefaCrm,
  listarTarefasContato,
  excluirContatoLgpd,
  moverContato,
  alternarFavorito,
  confirmarVenda,
} from "./actions";
import { Dica } from "@/components/dica";
import MarcadoresDoCliente from "@/components/marcadores";
import EtiquetasListas from "@/components/etiquetas-listas";
import type { Catalogo, Marcas } from "@/lib/marcadores";

export type Contato = {
  id: string;
  favorito?: boolean;
  nome: string;
  empresa?: string | null;
  telefone: string;
  tags: string[] | null;
  status_funil: string;
  email: string | null;
  data_nascimento: string | null;
  estado_civil: string | null;
  como_conheceu: string | null;
  created_at: string;
  venda_confirmar_em?: string | null;
  /** Quando o cartão entrou na fase atual (o mais recente fica no topo). */
  movido_em?: string | null;
  etiquetaIds: string[];
  listaIds: string[];
};

/** Empresa abreviada para o card (máx. 15 caracteres). */
function empresaCurta(empresa: string | null | undefined): string {
  const e = (empresa ?? "").trim();
  return e.length > 15 ? `${e.slice(0, 15).trimEnd()}…` : e;
}

export type Estagio = { id: string; key: string; label: string };

/** Uma cor de destaque por fase, pela ordem do funil (só visual; o banco não muda). */
const CORES_FASE = ["#7c5cff", "#2fa4e7", "#19b394", "#e8a33d", "#ff6b5b", "#d9549a", "#6b7bd6", "#4aa35a"];
const corDaFase = (i: number) => CORES_FASE[i % CORES_FASE.length];

type Nota = {
  id: string;
  tipo: string;
  conteudo: string;
  created_at: string;
  autor: string | null;
};

const ESTADO_CIVIL_LABEL: Record<string, string> = {
  solteiro: "Solteiro(a)",
  casado: "Casado(a)",
  uniao_estavel: "União estável",
  divorciado: "Divorciado(a)",
  viuvo: "Viúvo(a)",
};

function formatTelefone(telefone: string) {
  const digits = telefone.replace(/\D/g, "");
  if (digits.length < 10) return telefone;
  const ddd = digits.slice(-11, -9);
  const resto = digits.slice(-9);
  return `(${ddd}) ${resto.slice(0, 5)}-${resto.slice(5)}`;
}

function formatData(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CrmBoard({
  estagios,
  contatosIniciais,
  usaEmpresa = false,
  catalogo,
}: {
  catalogo: Catalogo;
  estagios: Estagio[];
  contatosIniciais: Contato[];
  usaEmpresa?: boolean;
}) {
  const router = useRouter();
  const [contatos, setContatos] = useState(contatosIniciais);
  // Sempre que o servidor manda dados novos (depois de salvar, mover, etc.), a tela acompanha na hora.
  useEffect(() => {
    setContatos(contatosIniciais);
    setSelecionado((s) => (s ? (contatosIniciais.find((c) => c.id === s.id) ?? s) : s));
  }, [contatosIniciais]);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<string | null>(null);
  const [selecionado, setSelecionado] = useState<Contato | null>(null);
  const [modo, setModo] = useState<"cartoes" | "lista">("cartoes");
  const [, startTransition] = useTransition();

  // O quadro ocupa exatamente o espaço livre da tela. Assim a página não rola
  // e só os cartões rolam por dentro, com os títulos das fases congelados.
  const quadroRef = useRef<HTMLDivElement>(null);
  const [alturaQuadro, setAlturaQuadro] = useState<number | null>(null);
  const [larguraQuadro, setLarguraQuadro] = useState<number | null>(null);
  useEffect(() => {
    function medir() {
      const el = quadroRef.current;
      if (!el) return;
      const topo = el.getBoundingClientRect().top + window.scrollY;
      const livre = window.innerHeight - topo - 16;
      setAlturaQuadro(Math.max(360, Math.floor(livre)));
      setLarguraQuadro(el.clientWidth);
    }
    medir();
    window.addEventListener("resize", medir);
    const ro = typeof ResizeObserver !== "undefined" && quadroRef.current ? new ResizeObserver(medir) : null;
    if (ro && quadroRef.current) ro.observe(quadroRef.current);
    return () => {
      window.removeEventListener("resize", medir);
      ro?.disconnect();
    };
  }, [modo]);

  // Quanto mais fases, menor a largura de cada coluna: diminui fontes e espaços
  // para tudo caber na tela, sem rolar para o lado.
  const larguraColuna = larguraQuadro ? (larguraQuadro - 14 * (estagios.length - 1)) / Math.max(estagios.length, 1) : 230;
  const D =
    larguraColuna >= 190
      ? { nome: "text-[13.5px]", sec: "text-[12px]", tag: "text-[10.5px]", card: "px-3.5 py-3", tit: "text-[12px]" }
      : larguraColuna >= 160
        ? { nome: "text-[12.5px]", sec: "text-[11px]", tag: "text-[10px]", card: "px-3 py-2.5", tit: "text-[11px]" }
        : larguraColuna >= 130
          ? { nome: "text-[11.5px]", sec: "text-[10px]", tag: "text-[9px]", card: "px-2.5 py-2", tit: "text-[10px]" }
          : { nome: "text-[10.5px]", sec: "text-[9px]", tag: "text-[8.5px]", card: "px-2 py-1.5", tit: "text-[9px]" };

  const porEstagio = useMemo(() => {
    const mapa = new Map<string, Contato[]>();
    for (const e of estagios) mapa.set(e.key, []);
    for (const c of contatos) {
      const lista = mapa.get(c.status_funil) ?? [];
      lista.push(c);
      mapa.set(c.status_funil, lista);
    }
    // Favoritos primeiro; depois quem entrou na fase por último (sobe para o topo);
    // o resto segue a ordem original.
    for (const lista of mapa.values()) {
      lista.sort(
        (a, b) =>
          Number(Boolean(b.favorito)) - Number(Boolean(a.favorito)) ||
          (b.movido_em ?? "").localeCompare(a.movido_em ?? ""),
      );
    }
    return mapa;
  }, [estagios, contatos]);

  function alternarEstrela(contactId: string, favorito: boolean) {
    setContatos((prev) => prev.map((c) => (c.id === contactId ? { ...c, favorito } : c)));
    setSelecionado((s) => (s && s.id === contactId ? { ...s, favorito } : s));
    startTransition(() => {
      alternarFavorito(contactId, favorito).then((r) => {
        if (r?.ok) return;
        // não salvou (sem permissão ou erro): desfaz a estrela na tela
        setContatos((prev) => prev.map((c) => (c.id === contactId ? { ...c, favorito: !favorito } : c)));
        setSelecionado((s) => (s && s.id === contactId ? { ...s, favorito: !favorito } : s));
      });
    });
  }

  function marcar(contactId: string, marcas: Marcas) {
    setContatos((prev) => prev.map((c) => (c.id === contactId ? { ...c, ...marcas } : c)));
    setSelecionado((s) => (s && s.id === contactId ? { ...s, ...marcas } : s));
  }

  function moverParaEstagio(contactId: string, novoEstagio: string) {
    setContatos((prev) =>
      prev.map((c) =>
        c.id === contactId
          ? { ...c, status_funil: novoEstagio, movido_em: new Date().toISOString() }
          : c,
      ),
    );
    startTransition(() => {
      moverContato(contactId, novoEstagio).then(() => router.refresh());
    });
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink-soft">
          {modo === "cartoes" ? "Arraste os cartões entre as fases. Clique para ver e preencher os detalhes." : "Todos os contatos e o que está preenchido. Clique numa linha para abrir os detalhes."}
        </p>
        <div className="inline-flex shrink-0 rounded-[10px] border border-border bg-surface p-0.5" role="group" aria-label="Modo de visualização">
          {(["cartoes", "lista"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModo(m)}
              aria-pressed={modo === m}
              className={`rounded-[8px] px-3 py-1.5 text-[12.5px] font-bold ${modo === m ? "bg-ink text-white" : "text-ink-soft hover:text-ink"}`}
            >
              {m === "cartoes" ? "Cartões" : "Lista"}
            </button>
          ))}
        </div>
      </div>

      {modo === "lista" && (
        <div
          ref={quadroRef}
          style={{ height: contatos.length === 0 ? undefined : (alturaQuadro ?? undefined) }}
          className="card max-h-[calc(100vh-230px)] overflow-auto"
        >
          {contatos.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-ink-faint">Nenhum contato ainda.</p>
          ) : (
            <table className="table-clean min-w-[820px] [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-surface [&_th]:shadow-[0_1px_0_var(--border)]">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Telefone</th>
                  <th>E-mail</th>
                  <th>Aniversário</th>
                  <th>Fase</th>
                  <th>Como conheceu</th>
                  <th>Etiquetas e listas</th>
                </tr>
              </thead>
              <tbody>
                {contatos.map((c) => (
                  <tr key={c.id} onClick={() => setSelecionado(c)} className="cursor-pointer hover:bg-surface-soft/60">
                    <td className="font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <Estrela ativa={Boolean(c.favorito)} onAlternar={() => alternarEstrela(c.id, !c.favorito)} lado="baixo" />
                        <span>
                          {c.nome}
                          {c.empresa?.trim() && (
                            <span className="block text-[12px] font-normal italic text-ink-soft" title={c.empresa}>
                              {empresaCurta(c.empresa)}
                            </span>
                          )}
                        </span>
                      </span>
                    </td>
                    <td>{formatTelefone(c.telefone)}</td>
                    <td>{c.email || "—"}</td>
                    <td>{c.data_nascimento ? c.data_nascimento.split("-").reverse().slice(0, 2).join("/") : "—"}</td>
                    <td>{estagios.find((e) => e.key === c.status_funil)?.label ?? c.status_funil}</td>
                    <td>{c.como_conheceu || "—"}</td>
                    <td>
                      {c.etiquetaIds.length + c.listaIds.length > 0 ? <MarcadoresDoCliente catalogo={catalogo} marcas={c} /> : c.tags?.length ? c.tags.join(", ") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {modo === "cartoes" && (
      <div
        ref={quadroRef}
        style={{ height: alturaQuadro ?? undefined }}
        className="max-h-[calc(100vh-230px)] min-h-[360px] overflow-auto"
      >
      {/* Faixa interna: cresce com a maior coluna, então TODAS as colunas têm a mesma altura
          (título congelado e área de soltar valem para a coluna inteira, mesmo rolando 300 cartões). */}
      <div className="flex min-h-full w-full gap-3.5 pb-2">
        {estagios.map((estagio, idx) => {
          const cor = corDaFase(idx);
          const lista = porEstagio.get(estagio.key) ?? [];
          const emFoco = colunaAlvo === estagio.key;
          return (
            <div
              key={estagio.id}
              style={{ minWidth: 96 }}
              className="flex flex-1 basis-0 flex-col"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (colunaAlvo !== estagio.key) setColunaAlvo(estagio.key);
              }}
              onDragLeave={(e) => {
                // passar por cima de um cartão ou do título não conta como sair da coluna
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                setColunaAlvo((atual) => (atual === estagio.key ? null : atual));
              }}
              onDrop={(e) => {
                e.preventDefault();
                const contactId = e.dataTransfer.getData("text/plain");
                setColunaAlvo(null);
                setArrastando(null);
                if (contactId) moverParaEstagio(contactId, estagio.key);
              }}
            >
              {/* Título da fase congelado: os cartões sobem e somem atrás dele ao rolar. */}
              <div
                style={{ borderTop: `4px solid ${cor}`, background: `color-mix(in srgb, ${cor} 12%, var(--bg))` }}
                className="sticky top-0 z-10 mb-1 flex items-center justify-between gap-2 rounded-t-[10px] px-2 py-2 shadow-[0_6px_6px_-6px_rgba(20,18,27,0.18)]"
              >
                <p className={`flex min-w-0 items-center gap-1.5 break-words ${D.tit} font-extrabold uppercase tracking-wide text-ink`}>
                  <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: cor }} />
                  {estagio.label}
                </p>
                <span style={{ background: cor }} className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white">
                  {lista.length}
                </span>
              </div>

              <div
                className={`flex min-h-[70px] flex-1 flex-col gap-2 rounded-[14px] p-1 transition-colors ${
                  emFoco ? "bg-purple/10" : ""
                }`}
              >
                {lista.length === 0 ? (
                  <div className="rounded-[14px] border border-dashed border-border px-3 py-6 text-center text-[12px] font-semibold text-ink-soft">
                    {emFoco ? "Solte aqui" : "Arraste um contato para cá"}
                  </div>
                ) : (
                  lista.map((contato) => (
                    <div
                      key={contato.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", contato.id);
                        e.dataTransfer.effectAllowed = "move";
                        setArrastando(contato.id);
                      }}
                      onDragEnd={() => {
                        setArrastando(null);
                        setColunaAlvo(null);
                      }}
                      onClick={() => setSelecionado(contato)}
                      className={`card cursor-grab ${D.card} active:cursor-grabbing ${
                        arrastando === contato.id ? "opacity-40" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className={`${D.nome} break-words font-bold`}>{contato.nome}</p>
                          {contato.empresa?.trim() && (
                            <p className={`${D.sec} italic text-ink-soft`} title={contato.empresa}>
                              {empresaCurta(contato.empresa)}
                            </p>
                          )}
                        </div>
                        <Estrela
                          ativa={Boolean(contato.favorito)}
                          onAlternar={() => alternarEstrela(contato.id, !contato.favorito)}
                        />
                      </div>
                      <p className={`mt-0.5 ${D.sec} text-ink-faint`}>
                        {formatTelefone(contato.telefone)}
                      </p>
                      <MarcadoresDoCliente catalogo={catalogo} marcas={contato} className="mt-1" />
                      {contato.venda_confirmar_em && <ConfirmarVenda contactId={contato.id} />}
                      {contato.tags && contato.tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {contato.tags.map((tag) => (
                            <span
                              key={tag}
                              className={`rounded-full bg-surface-soft px-2 py-0.5 ${D.tag} font-bold text-ink-soft`}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
      </div>
      )}

      {selecionado && (
        <ContactDrawer
          key={selecionado.id}
          contato={selecionado}
          catalogo={catalogo}
          onMarcar={(m) => marcar(selecionado.id, m)}
          estagios={estagios}
          usaEmpresa={usaEmpresa}
          onSalvo={(fd) => {
            const txt = (k: string) => String(fd.get(k) ?? "").trim();
            const alvo = selecionado.id;
            setContatos((prev) =>
              prev.map((c) =>
                c.id !== alvo
                  ? c
                  : {
                      ...c,
                      nome: txt("nome") || c.nome,
                      ...(fd.has("empresa") ? { empresa: txt("empresa") || null } : {}),
                      telefone: txt("telefone") || c.telefone,
                      email: txt("email") || null,
                      data_nascimento: txt("data_nascimento") || null,
                      estado_civil: txt("estado_civil") || null,
                      como_conheceu: txt("como_conheceu") || null,
                    },
              ),
            );
          }}
          onFechar={() => setSelecionado(null)}
          onMover={(novoEstagio) => {
            moverParaEstagio(selecionado.id, novoEstagio);
            setSelecionado((c) =>
              c ? { ...c, status_funil: novoEstagio } : c,
            );
          }}
          onExcluido={() => {
            setContatos((prev) => prev.filter((c) => c.id !== selecionado.id));
            setSelecionado(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

// O robô entendeu que houve venda: só vira venda com o OK do dono.
function ConfirmarVenda({ contactId }: { contactId: string }) {
  const router = useRouter();
  const [salvando, iniciar] = useTransition();
  const responder = (ok: boolean) =>
    iniciar(async () => {
      await confirmarVenda(contactId, ok);
      router.refresh();
    });
  return (
    <div className="mt-2 rounded-[10px] border border-coral/40 bg-coral/10 px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
      <p className="text-[11.5px] font-bold text-coral">Confirmar venda?</p>
      <div className="mt-1 flex gap-1.5">
        <button type="button" disabled={salvando} className="btn btn-primary btn-sm" onClick={() => responder(true)}>Confirmar</button>
        <button type="button" disabled={salvando} className="btn btn-secondary btn-sm" onClick={() => responder(false)}>Não</button>
      </div>
    </div>
  );
}

// Estrela dourada de favorito. A dica explica para que serve a cada passada do mouse.
function Estrela({
  ativa,
  onAlternar,
  lado = "baixo",
}: {
  ativa: boolean;
  onAlternar: () => void;
  lado?: "cima" | "baixo";
}) {
  return (
    <Dica
      lado={lado}
      texto={
        ativa
          ? "Só humano ligado. Tire a estrela para o robô voltar."
          : "Favorito liga o Só humano: o robô não responde este cliente."
      }
    >
      <button
        type="button"
        aria-label={ativa ? "Tirar dos favoritos" : "Marcar como favorito"}
        aria-pressed={ativa}
        draggable={false}
        onClick={(e) => {
          e.stopPropagation();
          onAlternar();
        }}
        className="-mr-1 -mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-purple"
      >
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
          <path
            d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9L12 2.6Z"
            fill={ativa ? "#E8A317" : "none"}
            stroke={ativa ? "#E8A317" : "currentColor"}
            strokeWidth="1.7"
            strokeLinejoin="round"
            className={ativa ? "" : "text-ink-faint"}
          />
        </svg>
      </button>
    </Dica>
  );
}

function ContactDrawer({
  contato,
  estagios,
  onFechar,
  onMover,
  onExcluido,
  onSalvo,
  usaEmpresa,
  catalogo,
  onMarcar,
}: {
  catalogo: Catalogo;
  onMarcar: (marcas: Marcas) => void;
  usaEmpresa: boolean;
  contato: Contato;
  estagios: Estagio[];
  onSalvo: (dados: FormData) => void;
  onFechar: () => void;
  onMover: (novoEstagio: string) => void;
  onExcluido: () => void;
}) {
  const [notas, setNotas] = useState<Nota[] | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [enviandoNota, setEnviandoNota] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);
  const carregando = notas === null;

  async function confirmarExclusao() {
    setExcluindo(true);
    setErroExclusao(null);
    const formData = new FormData();
    formData.set("contact_id", contato.id);
    const resultado = await excluirContatoLgpd(formData);
    setExcluindo(false);
    if (resultado?.erro) {
      setErroExclusao(resultado.erro);
      return;
    }
    onExcluido();
  }

  useEffect(() => {
    let ativo = true;
    buscarHistorico(contato.id).then((r) => {
      if (ativo) setNotas(r);
    });
    return () => {
      ativo = false;
    };
  }, [contato.id]);

  async function salvarNota(formData: FormData) {
    setEnviandoNota(true);
    await adicionarNota(formData);
    const atualizado = await buscarHistorico(contato.id);
    setNotas(atualizado);
    setEnviandoNota(false);
  }

  async function salvarContato(formData: FormData) {
    setSalvando(true);
    // Mostra já o que foi digitado no cartão; o servidor confirma em seguida.
    onSalvo(formData);
    onFechar();
    try {
      await atualizarContato(formData);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30" onClick={onFechar}>
      <div
        className="flex h-full w-full max-w-[440px] flex-col overflow-y-auto bg-surface px-6 py-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="font-display text-[19px] font-extrabold">{contato.nome}</h2>
            {contato.empresa?.trim() && <p className="text-[13px] italic text-ink-soft">{contato.empresa}</p>}
          </div>
          <button
            onClick={onFechar}
            className="rounded-full px-2 py-1 text-[13px] text-ink-faint hover:bg-surface-soft"
          >
            Fechar ✕
          </button>
        </div>

        <div className="mb-5">
          <label className="!mb-1.5">Fase no funil</label>
          <select
            defaultValue={contato.status_funil}
            onChange={(e) => onMover(e.target.value)}
            className="w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]"
          >
            {estagios.map((e) => (
              <option key={e.key} value={e.key}>
                {e.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] text-ink-faint">
            Também dá pra arrastar o card entre as colunas do funil.
          </p>
        </div>

        <div className="card mb-5 shrink-0 px-4 py-4">
          <EtiquetasListas
            semCartao
            contactId={contato.id}
            etiquetas={catalogo.etiquetas}
            listas={catalogo.listas}
            etiquetasAtivas={contato.etiquetaIds}
            listasAtivas={contato.listaIds}
            onMudou={onMarcar}
          />
        </div>

        <form action={salvarContato} className="card flex flex-col gap-3 px-4 py-4">
          <input type="hidden" name="contact_id" value={contato.id} />
          <p className="text-[12.5px] font-bold uppercase tracking-wide text-ink-faint">
            Dados do cliente
          </p>

          <div>
            <label htmlFor="nome">Nome</label>
            <input
              id="nome"
              name="nome"
              defaultValue={contato.nome}
              className="input"
            />
          </div>
          {usaEmpresa && (
            <div>
              <label htmlFor="empresa">Empresa</label>
              <input
                id="empresa"
                name="empresa"
                placeholder="Onde a pessoa trabalha ou o nome do negócio dela"
                defaultValue={contato.empresa ?? ""}
                className="input"
              />
            </div>
          )}
          <div>
            <label htmlFor="telefone">Telefone</label>
            <input
              id="telefone"
              name="telefone"
              defaultValue={contato.telefone}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="email">E-mail</label>
            <input
              id="email"
              name="email"
              type="email"
              defaultValue={contato.email ?? ""}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="data_nascimento">Aniversário</label>
            <input
              id="data_nascimento"
              name="data_nascimento"
              type="date"
              defaultValue={contato.data_nascimento ?? ""}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="estado_civil">Estado civil</label>
            <select
              id="estado_civil"
              name="estado_civil"
              defaultValue={contato.estado_civil ?? ""}
              className="select"
            >
              <option value="">Não informado</option>
              {Object.entries(ESTADO_CIVIL_LABEL).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="como_conheceu">Como conheceu</label>
            <input
              id="como_conheceu"
              name="como_conheceu"
              placeholder="Indicação, Instagram, passou na rua…"
              defaultValue={contato.como_conheceu ?? ""}
              className="input"
            />
          </div>

          <button
            type="submit"
            disabled={salvando}
            className="btn bg-ink px-4 py-2 text-[12.5px] text-white disabled:opacity-60"
          >
            {salvando ? "Salvando…" : "Salvar dados"}
          </button>
        </form>

        <TarefasDoContato contactId={contato.id} />

        <div className="mt-5">
          <p className="mb-2.5 text-[12.5px] font-bold uppercase tracking-wide text-ink-faint">
            Histórico e anotações
          </p>

          <form action={salvarNota} className="mb-3 flex gap-2">
            <input type="hidden" name="contact_id" value={contato.id} />
            <input
              name="conteudo"
              placeholder="Registrar o que foi conversado…"
              className="input flex-1"
            />
            <button
              type="submit"
              disabled={enviandoNota}
              className="btn bg-purple px-3.5 py-2 text-[12.5px] text-white disabled:opacity-60"
            >
              {enviandoNota ? "…" : "Anotar"}
            </button>
          </form>

          {carregando ? (
            <p className="text-[12.5px] text-ink-faint">Carregando…</p>
          ) : !notas || notas.length === 0 ? (
            <p className="rounded-[10px] bg-surface-soft px-4 py-5 text-center text-[12.5px] text-ink-faint">
              Ainda sem histórico. Toda mudança de fase e anotação aparece
              aqui.
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {notas.map((nota) => (
                <li
                  key={nota.id}
                  className={`rounded-[10px] border px-3.5 py-2.5 text-[12.5px] ${
                    nota.tipo === "mudanca_estagio"
                      ? "border-purple/25 bg-purple/5 text-ink-soft italic"
                      : "border-border bg-surface"
                  }`}
                >
                  <p>{nota.conteudo}</p>
                  <p className="mt-1 text-[11px] text-ink-faint">
                    {nota.autor ? `${nota.autor} · ` : ""}
                    {formatData(nota.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-6 border-t border-coral/20 pt-5">
          <p className="mb-1 text-[12.5px] font-bold uppercase tracking-wide text-coral">
            Zona de risco
          </p>
          <p className="mb-3 text-[12px] text-ink-faint">
            Apaga permanentemente este contato: dados pessoais, mensagens,
            agendamentos, notas, avaliações e o histórico de WhatsApp dele.
            Não pode ser desfeito.
          </p>

          <button
            type="button"
            onClick={() => {
              setErroExclusao(null);
              setConfirmandoExclusao(true);
            }}
            className="rounded-[10px] border border-coral/40 px-3.5 py-2 text-[12.5px] font-semibold text-coral hover:bg-coral/5"
          >
            Apagar contato
          </button>
        </div>
      </div>

      {confirmandoExclusao && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 px-4"
          onClick={(e) => {
            e.stopPropagation();
            if (!excluindo) setConfirmandoExclusao(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="titulo_exclusao"
            className="w-full max-w-[400px] rounded-[18px] bg-surface px-6 py-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="titulo_exclusao" className="font-display text-[18px] font-extrabold">
              Apagar {contato.nome}?
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
              Ao apagar, você remove <strong>todo o histórico</strong> deste contato: dados pessoais, conversas,
              agendamentos, anotações e avaliações. Isso não pode ser desfeito.
            </p>
            {erroExclusao && (
              <p role="alert" className="mt-3 text-[12.5px] font-semibold text-coral">
                {erroExclusao}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={excluindo}
                onClick={() => setConfirmandoExclusao(false)}
                className="rounded-[10px] border border-border px-4 py-2 text-[13px] font-semibold text-ink-soft disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindo}
                onClick={confirmarExclusao}
                autoFocus
                className="btn bg-coral px-4 py-2 text-[13px] text-white disabled:opacity-60"
              >
                {excluindo ? "Apagando…" : "Sim, apagar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type TarefaItem = Awaited<ReturnType<typeof listarTarefasContato>>[number];

function TarefasDoContato({ contactId }: { contactId: string }) {
  const [itens, setItens] = useState<TarefaItem[] | null>(null);
  const [tipo, setTipo] = useState<"tarefa" | "lembrete">("tarefa");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

  async function recarregar() {
    setItens(await listarTarefasContato(contactId));
  }

  useEffect(() => {
    let ativo = true;
    listarTarefasContato(contactId).then((r) => {
      if (ativo) setItens(r);
    });
    return () => {
      ativo = false;
    };
  }, [contactId]);

  async function salvar(formData: FormData, form: HTMLFormElement) {
    setEnviando(true);
    setErro(null);
    const r = await criarTarefaCrm(formData);
    setEnviando(false);
    if (r.erro) {
      setErro(r.erro);
      return;
    }
    form.reset();
    setTipo("tarefa");
    await recarregar();
  }

  async function alternar(t: TarefaItem) {
    await alternarTarefaCrm(t.id, t.status === "pendente");
    await recarregar();
  }

  async function apagar(t: TarefaItem) {
    await excluirTarefaCrm(t.id);
    await recarregar();
  }

  return (
    <div className="mt-5">
      <p className="mb-2.5 text-[12.5px] font-bold uppercase tracking-wide text-ink-faint">Tarefas e lembretes</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          salvar(new FormData(e.currentTarget), e.currentTarget);
        }}
        className="mb-3 flex flex-col gap-2 rounded-[12px] border border-border bg-surface-soft/50 p-3"
      >
        <input type="hidden" name="contact_id" value={contactId} />
        <div className="flex gap-2">
          <select
            name="tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as "tarefa" | "lembrete")}
            className="select w-[120px]"
            aria-label="Tipo"
          >
            <option value="tarefa">Tarefa</option>
            <option value="lembrete">Lembrete</option>
          </select>
          <input type="date" name="data" required min={hoje} defaultValue={hoje} className="input flex-1" aria-label="Data" />
        </div>
        <input
          name="titulo"
          required
          maxLength={200}
          placeholder={tipo === "tarefa" ? "Ex.: ligar para o cliente e chamar para jantar" : "Ex.: mandar WhatsApp convidando para o evento"}
          className="input"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11.5px] text-ink-faint">No dia, o aviso aparece no topo do sistema.</p>
          <button type="submit" disabled={enviando} className="btn bg-purple px-3.5 py-2 text-[12.5px] text-white disabled:opacity-60">
            {enviando ? "…" : tipo === "tarefa" ? "Criar tarefa" : "Criar lembrete"}
          </button>
        </div>
        {erro && <p className="text-[12px] font-semibold text-coral">{erro}</p>}
      </form>

      {itens === null ? (
        <p className="text-[12.5px] text-ink-faint">Carregando…</p>
      ) : itens.length === 0 ? (
        <p className="rounded-[10px] bg-surface-soft px-4 py-4 text-center text-[12.5px] text-ink-faint">Nenhuma tarefa ou lembrete para este cliente.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {itens.map((t) => {
            const feita = t.status === "concluida";
            const atrasada = !feita && t.data < hoje;
            return (
              <li key={t.id} className="flex items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5 text-[12.5px]">
                <input type="checkbox" checked={feita} onChange={() => alternar(t)} className="mt-0.5 h-4 w-4" aria-label="Marcar como feita" />
                <div className="min-w-0 flex-1">
                  <p className={feita ? "text-ink-faint line-through" : "font-semibold"}>{t.titulo}</p>
                  <p className={`mt-0.5 text-[11.5px] ${atrasada ? "font-bold text-coral" : "text-ink-faint"}`}>
                    {t.tipo === "tarefa" ? "Tarefa" : "Lembrete"} · {t.data.split("-").reverse().join("/")}
                    {atrasada ? " · atrasada" : ""}
                  </p>
                </div>
                <button type="button" onClick={() => apagar(t)} className="text-[11.5px] text-ink-faint hover:text-coral" aria-label="Apagar">
                  Apagar
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

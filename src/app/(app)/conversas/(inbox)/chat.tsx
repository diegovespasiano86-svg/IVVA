"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, Bot, Check, CheckCircle2, ChevronDown, ChevronUp, Clock3, Copy, Download, EllipsisVertical, FileText, Image as ImageIcon, Info, Mic, Pin, Search, Smile, Tag, Video, X } from "lucide-react";
import { encerrarConversa, enviarAnexo, responderConversa, restaurarBot } from "../actions";
import ChaveAtendimento from "./chave-atendimento";
import { BUCKET_ANEXOS, ROTULO_ANEXO, tamanhoLegivel, type TipoAnexo } from "@/lib/anexos";
import { createClient } from "@/lib/supabase/client";
import { AVISO_LGPD, NOME_RECEBIDO, lerRecebida, type TipoRecebido } from "@/lib/midia-recebida";
import PreviaAnexos from "./previa-anexos";
import { prepararAnexo, type AnexoPronto } from "./preparar-anexo";
import Menu from "./menu";
import AtalhoMarcas from "./atalho-marcas";
import Composer from "./composer";
import RascunhoForm from "./rascunho-form";
import { AVISO_JANELA } from "@/lib/janela-whatsapp";
import { alternar, useMarcas } from "./marcas";

export type Mensagem = {
  id: string;
  de: "contato" | "bot" | "humano";
  texto: string;
  hora: string;
  /** rótulo do dia: "Hoje", "Ontem" ou a data */
  dia: string;
  fontes: string[];
  anexo?: { tipo: TipoAnexo; nome: string; tamanho: number } | null;
};

const MIDIAS: Record<string, { icone: typeof Mic; nome: string }> = {
  "[imagem]": { icone: ImageIcon, nome: "Foto" },
  "[áudio]": { icone: Mic, nome: "Áudio" },
  "[vídeo]": { icone: Video, nome: "Vídeo" },
  "[documento]": { icone: FileText, nome: "Documento" },
};

const ICONE_RECEBIDO: Record<TipoRecebido, typeof Mic> = { imagem: ImageIcon, "vídeo": Video, "áudio": Mic, documento: FileText, figurinha: Smile };

/** Texto com links clicáveis e o termo pesquisado destacado. */
function Texto({ texto, termo }: { texto: string; termo: string }) {
  const destacar = (parte: string) => {
    if (!termo) return parte;
    const baixo = parte.toLowerCase();
    const saida: React.ReactNode[] = [];
    let de = 0;
    for (let i = baixo.indexOf(termo); i >= 0; i = baixo.indexOf(termo, de)) {
      saida.push(parte.slice(de, i), <mark key={i}>{parte.slice(i, i + termo.length)}</mark>);
      de = i + termo.length;
    }
    saida.push(parte.slice(de));
    return saida;
  };
  return (
    <>
      {texto.split(/(https?:\/\/[^\s]+)/g).map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="text-[var(--wa-acao)] underline">
            {destacar(p)}
          </a>
        ) : (
          <span key={i}>{destacar(p)}</span>
        ),
      )}
    </>
  );
}

export default function Chat({
  id,
  nome,
  subtitulo,
  status,
  mensagens,
  rascunho,
  janelaFechada,
  linkConvite,
  negocioId,
  regraRetorno,
  soHumano,
  painel,
  marcadores,
  quadroMarcas,
}: {
  id: string;
  nome: string;
  subtitulo: string;
  status: "bot" | "humano" | "encerrada";
  mensagens: Mensagem[];
  rascunho: { id: string; texto: string; fontes: string[] } | null;
  janelaFechada: boolean;
  /** link para o cliente chamar o número do negócio */
  linkConvite: string | null;
  negocioId: string;
  regraRetorno: string;
  soHumano: boolean;
  /** conteúdo de "Dados do contato" */
  painel: React.ReactNode;
  /** etiquetas e listas do cliente, em linha, abaixo do nome */
  marcadores: React.ReactNode;
  quadroMarcas: React.ReactNode;
}) {
  const [dados, setDados] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [busca, setBusca] = useState("");
  const [posicao, setPosicao] = useState(0);
  const [pendente, setPendente] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [longe, setLonge] = useState(false);
  const [enviando, iniciar] = useTransition();
  const rolagem = useRef<HTMLDivElement>(null);
  const colado = useRef(true);
  const { marcas, mudar } = useMarcas();
  const fixada = marcas.fixadas.includes(id);

  const termo = busca.trim().toLowerCase();
  // da mais recente para a mais antiga, como no WhatsApp
  const achados = termo ? mensagens.filter((m) => m.texto.toLowerCase().includes(termo)).map((m) => m.id).reverse() : [];
  const atual = achados[Math.min(posicao, achados.length - 1)];

  const irAoFim = () => rolagem.current?.scrollTo({ top: rolagem.current.scrollHeight });

  // Abre no fim e acompanha mensagens novas só se a pessoa já estava no fim.
  const ultima = mensagens[mensagens.length - 1]?.id;
  useLayoutEffect(() => {
    if (colado.current) irAoFim();
  }, [ultima, pendente, rascunho?.id]);

  // Abrir emojis ou os dados do contato muda a altura: quem estava no fim continua no fim.
  useEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const o = new ResizeObserver(() => {
      if (colado.current) el.scrollTop = el.scrollHeight;
    });
    o.observe(el);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    if (atual) document.getElementById(`m-${atual}`)?.scrollIntoView({ block: "center" });
  }, [atual]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 2200);
    return () => clearTimeout(t);
  }, [aviso]);

  function enviar(texto: string) {
    return new Promise<boolean>((resolver) => {
      setErro(null);
      setPendente(texto);
      colado.current = true;
      iniciar(async () => {
        const fd = new FormData();
        fd.set("conversation_id", id);
        fd.set("conteudo", texto);
        let falha: string | null;
        try {
          falha = (await responderConversa({ erro: null }, fd)).erro;
        } catch {
          falha = "Sem conexão. Confira a internet e tente de novo.";
        }
        setErro(falha);
        setPendente(null);
        resolver(!falha);
      });
    });
  }

  const [anexos, setAnexos] = useState<AnexoPronto[]>([]);
  const [subindo, setSubindo] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);

  async function escolherArquivos(lista: File[], comoDocumento: boolean) {
    setErro(null);
    const prontos: AnexoPronto[] = [];
    for (const f of lista.slice(0, 10)) {
      try {
        prontos.push(await prepararAnexo(f, comoDocumento));
      } catch (e) {
        setErro(`${f.name}: ${e instanceof Error ? e.message : "não consegui abrir o arquivo."}`);
      }
    }
    if (prontos.length) setAnexos((a) => [...a, ...prontos].slice(0, 10));
  }

  /** Envia um por um; o que falhar continua na prévia para tentar de novo. */
  async function enviarArquivos(legendas: string[]) {
    setErro(null);
    colado.current = true;
    const fila = [...anexos];
    for (let i = 0; i < fila.length; i++) {
      const a = fila[i];
      setSubindo(fila.length > 1 ? `Enviando ${i + 1} de ${fila.length}…` : "Enviando…");
      let falha: string | null;
      try {
        const path = `${negocioId}/${crypto.randomUUID()}.${a.extensao}`;
        const { error } = await createClient().storage.from(BUCKET_ANEXOS).upload(path, new Blob([a.blob], { type: a.mime }), { contentType: a.mime });
        falha = error
          ? "Não consegui guardar o arquivo. Confira a internet; se persistir, o espaço de anexos pode estar cheio."
          : (await enviarAnexo({ conversationId: id, legenda: legendas[i] ?? "", anexo: { tipo: a.tipo, path, nome: a.nome, mime: a.mime, tamanho: a.blob.size } })).erro;
      } catch {
        falha = "Sem conexão. Confira a internet e tente de novo.";
      }
      if (falha) {
        setErro(falha);
        break;
      }
      setAnexos((atuais) => atuais.filter((x) => x !== a));
    }
    setSubindo(null);
  }

  async function copiar(texto: string, feito = "Mensagem copiada") {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso(feito);
    } catch {
      setAviso("Não consegui copiar");
    }
  }

  function fecharBusca() {
    setBuscando(false);
    setBusca("");
    setPosicao(0);
  }

  const formEncerrar = (acao: (f: FormData) => Promise<void>, rotulo: string, icone: React.ReactNode) => (
    <form action={acao}>
      <input type="hidden" name="conversation_id" value={id} />
      <button type="submit">
        {icone} {rotulo}
      </button>
    </form>
  );

  return (
    <div className="flex h-full min-h-0">
      <div
        className={`${dados ? "hidden lg:flex" : "flex"} relative min-w-0 flex-1 flex-col`}
        onDragOver={(e) => {
          if (status === "encerrada" || janelaFechada || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          if (status !== "encerrada" && !janelaFechada) void escolherArquivos(Array.from(e.dataTransfer.files), false);
        }}
      >
        {arrastando && (
          <div className="wa-topo pointer-events-none absolute inset-0 z-50 flex items-center justify-center border-2 border-dashed border-[var(--wa-acao)] text-[18px]">
            Solte o arquivo aqui
          </div>
        )}
        {anexos.length > 0 && (
          <PreviaAnexos
            anexos={anexos}
            subindo={subindo}
            erro={erro}
            onRemover={(a) => setAnexos((atuais) => atuais.filter((x) => x !== a))}
            onFechar={() => {
              setAnexos([]);
              setErro(null);
            }}
            onMais={(f) => void escolherArquivos(f, false)}
            onEnviar={(l) => void enviarArquivos(l)}
          />
        )}
        {/* ---- cabeçalho ---- */}
        <header className="wa-topo flex shrink-0 items-center gap-1 border-b border-[var(--wa-linha)] px-2 md:px-3">
          <Link href="/conversas" className="wa-icone md:!hidden" aria-label="Voltar para as conversas">
            <ArrowLeft size={21} />
          </Link>
          <button type="button" onClick={() => setDados(true)} className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left" title="Dados do contato">
            <span className="wa-avatar h-10 w-10 text-[14px]" aria-hidden="true">
              {nome.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[16px] leading-[21px]">{nome}</span>
              <span className="block truncate text-[13px] leading-[18px] text-[var(--wa-fraco)]">{subtitulo}</span>
              {marcadores}
            </span>
          </button>
          {status !== "encerrada" && <ChaveAtendimento id={id} status={status} soHumano={soHumano} />}
          <AtalhoMarcas botao={<Tag size={20} />}>{quadroMarcas}</AtalhoMarcas>
          <button type="button" className="wa-icone" aria-label="Pesquisar na conversa" title="Pesquisar na conversa" aria-expanded={buscando} onClick={() => (buscando ? fecharBusca() : setBuscando(true))}>
            <Search size={20} />
          </button>
          <Menu rotulo="Mais opções" botao={<EllipsisVertical size={20} />}>
            <button type="button" onClick={() => setDados(true)}>
              <Info size={17} /> Dados do contato
            </button>
            <button type="button" onClick={() => mudar((m) => ({ ...m, fixadas: alternar(m.fixadas, id) }))}>
              <Pin size={17} /> {fixada ? "Desafixar conversa" : "Fixar conversa"}
            </button>
            {status === "humano" && formEncerrar(restaurarBot, "Devolver ao robô", <Bot size={17} />)}
            {status !== "encerrada" && formEncerrar(encerrarConversa, "Encerrar conversa", <CheckCircle2 size={17} />)}
            <Link href="/conversas">
              <X size={17} /> Fechar conversa
            </Link>
          </Menu>
        </header>

        {status === "humano" && (
          <p className="wa-topo !min-h-0 shrink-0 border-b border-[var(--wa-linha)] px-4 py-1.5 text-center text-[12.5px] text-[var(--wa-fraco)]">
            Você está atendendo. {soHumano ? "Este cliente está marcado como só seu." : regraRetorno}{" "}
            <Link href="/robo/regras" className="font-semibold text-[var(--wa-acao)]">Mudar regra</Link>
          </p>
        )}

        {buscando && (
          <div className="wa-topo flex shrink-0 items-center gap-1 border-b border-[var(--wa-linha)] px-3 !min-h-0 py-1.5">
            <div className="wa-busca flex h-9 flex-1 items-center gap-3 px-4">
              <Search size={15} className="text-[var(--wa-fraco)]" />
              <input
                autoFocus
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setPosicao(0);
                  colado.current = false;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") fecharBusca();
                  if (e.key === "Enter" && achados.length) setPosicao((p) => (p + 1) % achados.length);
                }}
                placeholder="Pesquisar nesta conversa"
                aria-label="Pesquisar nesta conversa"
                className="flex-1"
              />
              {termo && <span className="text-[12px] text-[var(--wa-fraco)]">{achados.length ? `${Math.min(posicao, achados.length - 1) + 1} de ${achados.length}` : "Nada encontrado"}</span>}
            </div>
            <button type="button" className="wa-icone" aria-label="Resultado anterior" disabled={!achados.length || posicao >= achados.length - 1} onClick={() => setPosicao((p) => p + 1)}>
              <ChevronUp size={19} />
            </button>
            <button type="button" className="wa-icone" aria-label="Próximo resultado" disabled={!achados.length || posicao <= 0} onClick={() => setPosicao((p) => p - 1)}>
              <ChevronDown size={19} />
            </button>
            <button type="button" className="wa-icone" aria-label="Fechar pesquisa" onClick={fecharBusca}>
              <X size={19} />
            </button>
          </div>
        )}

        {/* ---- mensagens ---- */}
        <div className="wa-fundo flex min-h-0 flex-1 flex-col">
          <div
            ref={rolagem}
            onScroll={(e) => {
              const el = e.currentTarget;
              const falta = el.scrollHeight - el.scrollTop - el.clientHeight;
              colado.current = falta < 80;
              setLonge(falta > 300);
            }}
            className="relative flex-1 overflow-y-auto px-4 py-3 md:px-[6%]"
          >
            <div className="flex flex-col">
              {mensagens.length === 0 && <p className="wa-pilula">Sem mensagens ainda.</p>}
              {mensagens.map((m, i) => {
                const antes = mensagens[i - 1];
                const novoDia = antes?.dia !== m.dia;
                const inicio = novoDia || antes?.de !== m.de;
                const saida = m.de !== "contato";
                // arquivo do cliente: só o aviso (nunca o arquivo)
                const recebida = m.de === "contato" ? lerRecebida(m.texto) : null;
                const IconeRecebido = recebida ? ICONE_RECEBIDO[recebida.tipo] : null;
                const midia = m.anexo || recebida ? undefined : MIDIAS[m.texto];
                const url = `/conversas/anexo/${m.id}`;
                const legenda = recebida ? recebida.legenda : m.anexo && m.texto === ROTULO_ANEXO[m.anexo.tipo] ? "" : m.texto;
                return (
                  <div key={m.id} id={`m-${m.id}`} className="flex flex-col">
                    {novoDia && <p className="wa-pilula my-2">{m.dia}</p>}
                    <div className={`flex ${saida ? "justify-end" : "justify-start"} ${inicio ? "mt-2.5" : "mt-0.5"}`}>
                      <div className={`wa-balao ${atual === m.id ? "ring-2 ring-[var(--wa-acao)]" : ""}`} data-de={m.de} data-inicio={inicio}>
                        <div className="absolute right-0 top-0">
                          <Menu rotulo="Opções da mensagem" alinhar={saida ? "fim" : "inicio"} className="wa-seta" botao={<ChevronDown size={18} />}>
                            <button type="button" onClick={() => void copiar(m.texto)}>
                              <Copy size={17} /> Copiar
                            </button>
                          </Menu>
                        </div>
                        {saida && inicio && (
                          <span className={`mb-0.5 block text-[12.5px] font-semibold ${m.de === "bot" ? "text-teal" : "text-[var(--wa-acao)]"}`}>{m.de === "bot" ? "Robô" : "Equipe"}</span>
                        )}
                        {m.anexo?.tipo === "foto" && (
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element -- link privado e temporário */}
                            <img src={url} alt={m.anexo.nome} className="wa-midia" onLoad={() => colado.current && irAoFim()} />
                          </a>
                        )}
                        {m.anexo?.tipo === "video" && <video src={url} controls preload="metadata" className="wa-midia" />}
                        {m.anexo?.tipo === "documento" && (
                          <a href={`${url}?baixar=1`} className="wa-documento" title="Baixar documento">
                            <FileText size={28} className="shrink-0 text-[var(--wa-acao)]" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{m.anexo.nome}</span>
                              <span className="text-[12px] text-[var(--wa-fraco)]">{tamanhoLegivel(m.anexo.tamanho)}</span>
                            </span>
                            <Download size={18} className="shrink-0 text-[var(--wa-fraco)]" />
                          </a>
                        )}
                        {recebida && IconeRecebido && (
                          <span className="wa-documento">
                            <IconeRecebido size={26} className="shrink-0 text-[var(--wa-fraco)]" />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">{NOME_RECEBIDO[recebida.tipo]} {recebida.tipo === "imagem" || recebida.tipo === "figurinha" ? "enviada" : "enviado"} pelo cliente</span>
                              <span className="block text-[12.5px] leading-4 text-[var(--wa-fraco)]">{AVISO_LGPD}</span>
                            </span>
                          </span>
                        )}
                        {midia ? (
                          <span className="inline-flex items-center gap-1.5 italic text-[var(--wa-fraco)]">
                            <midia.icone size={16} /> {midia.nome}
                          </span>
                        ) : (
                          <Texto texto={legenda} termo={termo} />
                        )}
                        <span className="wa-hora">
                          {m.hora}
                          {saida && <Check size={14} aria-label="Enviada" />}
                        </span>
                        {m.de === "bot" && m.fontes.length > 0 && (
                          <details className="clear-both mt-1.5 text-[12px] text-[var(--wa-fraco)]">
                            <summary className="cursor-pointer select-none font-semibold">Fonte da resposta</summary>
                            <ul className="mt-1 flex flex-col gap-1">
                              {m.fontes.map((f, n) => (
                                <li key={n} className="rounded-md bg-[var(--wa-linha)] px-2 py-1">{f}</li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {pendente && (
                <div className="mt-2.5 flex justify-end">
                  <div className="wa-balao" data-de="humano" data-inicio="true">
                    {pendente}
                    <span className="wa-hora">
                      <Clock3 size={13} aria-label="Enviando" />
                    </span>
                  </div>
                </div>
              )}
              {rascunho && status !== "encerrada" && <RascunhoForm key={rascunho.id} rascunhoId={rascunho.id} texto={rascunho.texto} fontes={rascunho.fontes} />}
            </div>
          </div>
          {longe && (
            <button type="button" onClick={irAoFim} aria-label="Ir para a última mensagem" title="Ir para a última mensagem" className="wa-campo wa-icone absolute bottom-3 right-4">
              <ChevronDown size={22} />
            </button>
          )}
          {aviso && <p role="status" className="wa-pilula absolute bottom-3 left-1/2 -translate-x-1/2">{aviso}</p>}
        </div>

        {/* ---- digitação ---- */}
        <div className="wa-fundo shrink-0">
          <div className="relative">
            {erro && <p role="alert" className="wa-pilula mx-3 mb-1 !max-w-none !text-coral font-semibold">{erro}</p>}
            {status === "encerrada" ? (
              <p className="wa-topo flex items-center justify-center px-4 text-center text-[13.5px] text-[var(--wa-fraco)]">Esta conversa foi encerrada. Quando o cliente escrever de novo, ela volta para a lista.</p>
            ) : (
              janelaFechada ? (
                <div className="wa-topo flex flex-col items-center justify-center gap-2 px-4 py-3 text-center text-[13.5px] text-[var(--wa-fraco)]">
                  <p>{AVISO_JANELA}</p>
                  {linkConvite && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copiar(linkConvite, "Link copiado")}>
                      <Copy size={15} /> Copiar link para o cliente me chamar
                    </button>
                  )}
                </div>
              ) : (
                <Composer key={id} conversationId={id} enviando={enviando} onEnviar={enviar} onArquivos={(f, doc) => void escolherArquivos(f, doc)} />
              )
            )}
          </div>
        </div>
      </div>

      {/* ---- dados do contato ---- */}
      {dados && (
        <aside aria-label="Dados do contato" className="wa-painel-lateral flex w-full shrink-0 flex-col border-l lg:w-[360px]">
          <div className="wa-topo flex shrink-0 items-center gap-3 px-3">
            <button type="button" className="wa-icone" aria-label="Fechar dados do contato" onClick={() => setDados(false)}>
              <X size={20} />
            </button>
            <h2 className="text-[16px]">Dados do contato</h2>
          </div>
          <div className="flex-1 overflow-y-auto">{painel}</div>
        </aside>
      )}
    </div>
  );
}

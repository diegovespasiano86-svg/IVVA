"use client";

import { Building2, CircleHelp, ImagePlus, Package, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Dica } from "@/components/dica";
import { createClient } from "@/lib/supabase/client";
import { BUCKET_MIDIAS, LIMITES, MAX_ENVIO_POR_RESPOSTA, MAX_TOTAL_MB, MAX_VIDEO_MB, REGRAS_PADRAO, SITUACOES, type Regras, type Situacao, type TipoMidia } from "@/lib/midias";
import { prepararArquivo } from "@/lib/midias-arquivo";

export type Item = { id: string; nome: string; categoria: string | null; preco: number };
type Area = "empresa" | "produtos" | "videos" | "geral";
export type Arquivo = { id: string; tipo: TipoMidia; path: string; legenda: string; tamanho: number; itemId: string | null; url: string };

const MB = 1048576;
const dinheiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const decimal = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

// Opções prontas de um clique; o dono ainda pode ligar e desligar uma a uma na tabela.
const soPedidos = (ligado: boolean): Regras => ({
  pediu: { foto: ligado, video: ligado },
  pergunta: { foto: false, video: false },
  pedido: { foto: false, video: false },
  sugestao: { foto: false, video: false },
  empresa: { foto: false, video: false },
  perguntar_video: true,
});
const PRONTAS: { rotulo: string; regras: Regras }[] = [
  { rotulo: "Recomendado", regras: REGRAS_PADRAO },
  { rotulo: "Só quando pedirem", regras: soPedidos(true) },
  { rotulo: "Não enviar", regras: soPedidos(false) },
];
const iguais = (a: Regras, b: Regras) => a.perguntar_video === b.perguntar_video && SITUACOES.every(({ id }) => a[id].foto === b[id].foto && a[id].video === b[id].video);

/** Por que não cabe mais ali, e o que fazer. */
function semVaga(itemId: string | null, tipo: TipoMidia): string {
  if (tipo === "video") return `o limite é de ${LIMITES.total.video} vídeos no total e ${LIMITES.item.video} por produto. Apague um vídeo para colocar outro.`;
  if (itemId) return `este produto já tem ${LIMITES.item.foto} fotos. Apague uma para colocar outra.`;
  return `a área "Sua empresa" aceita ${LIMITES.empresa.foto} fotos (fachada, equipe e produção). Foto de produto vai em "Produtos e serviços", no próprio produto.`;
}

function mensagemDoBanco(msg: string, itemId: string | null, tipo: TipoMidia): string {
  if (msg.includes("midia_limite_item")) return semVaga(itemId, tipo);
  if (msg.includes("midia_limite_quantidade")) return `você chegou ao limite de ${LIMITES.total[tipo]} ${tipo === "foto" ? "fotos" : "vídeos"} no total. Apague um arquivo para colocar outro.`;
  if (msg.includes("midia_limite_total")) return `o espaço de ${MAX_TOTAL_MB} MB está cheio. Apague arquivos que não usa mais.`;
  if (msg.includes("midia_formato_ou_tamanho")) return "formato ou tamanho não aceito. Use foto JPG, PNG ou WEBP, ou vídeo MP4.";
  return "não consegui salvar agora. Tente de novo.";
}

/** Envia um ou mais arquivos para um destino (empresa = itemId vazio). Devolve as mensagens do que falhou. */
async function enviarArquivos(tenantId: string, itemId: string | null, tipo: TipoMidia, lista: File[], vagas: number, vagasNoTotal: number): Promise<string[]> {
  const sb = createClient();
  const falhas: string[] = [];
  let livres = Math.max(0, Math.min(vagas, vagasNoTotal));
  const sobraram: string[] = [];
  for (const f of lista) {
    if (livres <= 0) {
      sobraram.push(f.name);
      continue;
    }
    try {
      const pronto = await prepararArquivo(f);
      if (pronto.tipo !== tipo) throw new Error(tipo === "foto" ? "aqui entram só fotos. Envie o vídeo na área de vídeos." : "aqui entram só vídeos MP4.");
      const path = `${tenantId}/${crypto.randomUUID()}.${pronto.extensao}`;
      const subida = await sb.storage.from(BUCKET_MIDIAS).upload(path, pronto.blob, { contentType: pronto.mime, cacheControl: "31536000" });
      if (subida.error) throw new Error("não consegui enviar o arquivo. Confira a internet e tente de novo.");
      const registro = await sb.from("midias").insert({ tenant_id: tenantId, product_id: itemId, tipo: pronto.tipo, path });
      if (registro.error) {
        await sb.storage.from(BUCKET_MIDIAS).remove([path]);
        throw new Error(mensagemDoBanco(registro.error.message, itemId, tipo));
      }
      livres--;
    } catch (e) {
      falhas.push(`${f.name}: ${e instanceof Error ? e.message : "falhou."}`);
    }
  }
  // Um aviso só para tudo o que não coube, em vez de repetir por arquivo.
  if (sobraram.length > 0) {
    const motivo = vagasNoTotal < vagas ? mensagemDoBanco("midia_limite_quantidade", itemId, tipo) : semVaga(itemId, tipo);
    falhas.push(`${sobraram.length === 1 ? `"${sobraram[0]}" não foi enviado` : `${sobraram.length} arquivos não foram enviados`}: ${motivo}`);
  }
  return falhas;
}

/** Balão de ajuda: aparece ao passar o mouse, focar ou tocar no "?". */
function Ajuda({ texto, alinhar = "inicio" }: { texto: string; alinhar?: "inicio" | "centro" }) {
  return (
    <Dica texto={texto} lado="baixo" alinhar={alinhar} className="align-middle">
      <button type="button" aria-label={texto} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-faint hover:bg-purple/10 hover:text-purple">
        <CircleHelp size={15} aria-hidden="true" />
      </button>
    </Dica>
  );
}

function Erros({ lista }: { lista: string[] }) {
  if (lista.length === 0) return null;
  return (
    <ul role="alert" className="mb-3 flex flex-col gap-1 rounded-[12px] border border-coral/40 bg-coral/10 px-3 py-2.5 text-[12.5px] font-semibold text-coral">
      {lista.map((e) => <li key={e}>{e}</li>)}
    </ul>
  );
}

/** Espaço vazio: clique ou arraste. */
function Vazio({ rotulo, tipo, enviando, aoEscolher, varios = false, dica, alinhar = "centro" }: { rotulo: string; tipo: TipoMidia; enviando: boolean; aoEscolher: (f: File[]) => void; varios?: boolean; dica: string; alinhar?: "inicio" | "centro" | "fim" }) {
  const input = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);
  return (
    <>
      <Dica texto={dica} alinhar={alinhar} className="w-full">
      <button
        type="button"
        disabled={enviando}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setSobre(true);
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          if (!enviando) aoEscolher(Array.from(e.dataTransfer.files).slice(0, varios ? 20 : 1));
        }}
        className={`group flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-[12px] border-2 border-dashed px-2 text-center text-[12px] font-semibold transition-all duration-300 hover:-translate-y-1 hover:border-purple hover:bg-purple/5 hover:text-purple hover:shadow-[0_18px_40px_-22px_rgba(109,91,224,0.55)] disabled:animate-pulse disabled:opacity-60 motion-reduce:transform-none ${sobre ? "border-purple bg-purple/5 text-purple" : "border-border text-ink-soft"}`}
      >
        {enviando ? "Enviando…" : (
          <>
            <span aria-hidden="true" className="transition-transform duration-300 group-hover:scale-125 motion-reduce:transform-none">
              {tipo === "foto" ? <ImagePlus size={22} /> : <Video size={22} />}
            </span>
            {rotulo}
          </>
        )}
      </button>
      </Dica>
      <input
        ref={input}
        type="file"
        hidden
        multiple={varios}
        accept={tipo === "foto" ? "image/jpeg,image/png,image/webp" : "video/mp4"}
        onChange={(e) => {
          const escolhidos = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (escolhidos.length) aoEscolher(escolhidos);
        }}
      />
    </>
  );
}

function Medidor({ rotulo, usado, limite, texto }: { rotulo: string; usado: number; limite: number; texto: string }) {
  return (
    <div>
      <p className="mb-1 flex justify-between gap-2 text-[12.5px]">
        <span className="font-semibold">{rotulo}</span>
        <span className="text-ink-soft tabular-nums">{texto}</span>
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-surface-soft">
        <div className="h-full rounded-full bg-[linear-gradient(90deg,#2fbf9f,#8b7fe8)] transition-[width] duration-500" style={{ width: `${Math.min(100, (usado / limite) * 100)}%` }} />
      </div>
    </div>
  );
}

function Chave({ ligada, rotulo, aoMudar }: { ligada: boolean; rotulo: string; aoMudar: () => void }) {
  return <input type="checkbox" role="switch" className="toggle align-middle" checked={ligada} onChange={aoMudar} aria-label={rotulo} />;
}

export default function PainelMidias({ tenantId, itens, arquivos, itemInicial, regrasIniciais }: { tenantId: string; itens: Item[]; arquivos: Arquivo[]; itemInicial: string | null; regrasIniciais: Regras }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erros, setErros] = useState<{ area: Area; lista: string[] }>({ area: "geral", lista: [] });
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [mostrar, setMostrar] = useState(11);
  const [sobreVideo, setSobreVideo] = useState(itemInicial ?? "");
  const [regras, setRegras] = useState(regrasIniciais);
  const [situacao, setSituacao] = useState<Situacao>("pergunta");
  const [salvo, setSalvo] = useState("");
  const fila = useRef(Promise.resolve());

  const fotos = arquivos.filter((a) => a.tipo === "foto");
  const videos = arquivos.filter((a) => a.tipo === "video");
  const daEmpresa = fotos.filter((a) => !a.itemId);
  const usado = arquivos.reduce((s, a) => s + a.tamanho, 0) / MB;
  const nomeDe = (id: string | null) => (id ? (itens.find((i) => i.id === id)?.nome ?? "Item arquivado") : "Empresa");

  const erroEm = (area: Area, lista: string[]) => setErros({ area, lista });
  const errosDe = (area: Area) => (erros.area === area ? erros.lista : []);

  async function enviar(chave: string, itemId: string | null, tipo: TipoMidia, lista: File[], vagas: number) {
    if (enviando) return;
    const area: Area = tipo === "video" ? "videos" : itemId ? "produtos" : "empresa";
    setEnviando(chave);
    erroEm(area, []);
    const livresNoTotal = LIMITES.total[tipo] - (tipo === "foto" ? fotos.length : videos.length);
    erroEm(area, await enviarArquivos(tenantId, itemId, tipo, lista, vagas, livresNoTotal));
    setEnviando(null);
    router.refresh();
  }

  async function apagar(a: Arquivo) {
    setConfirmar(null);
    const sb = createClient();
    const arquivo = await sb.storage.from(BUCKET_MIDIAS).remove([a.path]);
    const linha = arquivo.error ? arquivo : await sb.from("midias").delete().eq("id", a.id);
    if (linha.error) erroEm("geral", ["Não consegui apagar agora. Tente de novo."]);
    router.refresh();
  }

  async function salvarLegenda(a: Arquivo, legenda: string) {
    const texto = legenda.trim();
    if (texto === a.legenda) return;
    const r = await createClient().from("midias").update({ legenda: texto || null }).eq("id", a.id);
    if (r.error) erroEm("geral", ["Não consegui salvar a legenda. Tente de novo."]);
    else router.refresh();
  }

  // Salva sozinho; em fila, para dois cliques seguidos não chegarem fora de ordem.
  function mudarRegras(novas: Regras) {
    setRegras(novas);
    setSalvo("Salvando…");
    fila.current = fila.current.then(async () => {
      const r = await createClient().from("midia_config").upsert({ tenant_id: tenantId, regras: novas, updated_at: new Date().toISOString() });
      setSalvo(r.error ? "Não salvou. Tente de novo." : "Salvo");
    });
  }

  function cartao(a: Arquivo, titulo: string, comLegenda: boolean) {
    return (
      <figure key={a.id} className="group min-w-0">
        <div className="card-lift aspect-square overflow-hidden rounded-[12px] border border-border bg-surface-soft">
          {a.tipo === "foto" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={a.url} alt={a.legenda || titulo} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110 motion-reduce:transform-none" />
          ) : (
            <video src={`${a.url}#t=0.1`} controls preload="metadata" className="h-full w-full object-cover" />
          )}
        </div>
        <figcaption className="mt-1">
          <p className="truncate text-[12px] font-bold" title={titulo}>{titulo}</p>
          {comLegenda && (
            <input defaultValue={a.legenda} onBlur={(e) => void salvarLegenda(a, e.target.value)} maxLength={200} placeholder="O que é? Ex.: fachada" aria-label="Legenda" className="input mt-1 !h-8 w-full !text-[12px]" />
          )}
          <p className="flex items-center justify-between gap-2 text-[11px] text-ink-faint">
            <span>{a.tamanho >= MB ? `${decimal(a.tamanho / MB)} MB` : `${Math.max(1, Math.round(a.tamanho / 1024))} KB`}</span>
            {confirmar === a.id ? (
              <button type="button" onClick={() => void apagar(a)} className="font-bold text-coral">Apagar mesmo?</button>
            ) : (
              <button type="button" onClick={() => setConfirmar(a.id)} className="font-semibold hover:text-coral">Apagar</button>
            )}
          </p>
        </figcaption>
      </figure>
    );
  }

  const norm = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const fotosDo = (id: string) => fotos.filter((a) => a.itemId === id);
  const ordem = (i: Item) => (i.id === itemInicial ? 0 : fotosDo(i.id).length > 0 ? 1 : 2);
  const filtrados = itens.filter((i) => norm(`${i.nome} ${i.categoria ?? ""}`).includes(norm(busca))).sort((a, b) => ordem(a) - ordem(b));
  // Produtos que ainda podem receber vídeo.
  const opcoesVideo = itens.filter((i) => !videos.some((v) => v.itemId === i.id));
  const destinoVideo = opcoesVideo.some((i) => i.id === sobreVideo) ? sobreVideo : "";

  // Prévia: usa um produto que já tem foto (ou o primeiro) e os arquivos de verdade quando existem.
  const exemplo = itens.find((i) => fotosDo(i.id).length > 0) ?? itens[0];
  const nomeEx = exemplo?.nome ?? "Produto exemplo";
  const precoEx = exemplo && exemplo.preco > 0 ? dinheiro.format(exemplo.preco) : "";
  const conversa: Record<Situacao, [string, string]> = {
    pediu: [`Tem foto de ${nomeEx}?`, "Tenho sim, olha só:"],
    pergunta: [`Me fala sobre ${nomeEx}`, precoEx ? `${nomeEx} sai por ${precoEx}.` : `Claro! ${nomeEx} é um dos nossos.`],
    pedido: [`Quero pedir ${nomeEx}`, `Anotado: ${nomeEx}. Confirma que é este?`],
    sugestao: ["O que você me indica?", `Indico ${nomeEx}.`],
    empresa: ["Me conta sobre vocês?", "Com prazer! Um pouco de nós:"],
  };
  const sobreEmpresa = situacao === "empresa";
  const arquivoEx = (tipo: TipoMidia) => arquivos.find((a) => a.tipo === tipo && a.itemId === (sobreEmpresa ? null : (exemplo?.id ?? "")));
  const legendaEx = sobreEmpresa ? "Nossa empresa" : [nomeEx, precoEx].filter(Boolean).join(" · ");
  const oferece = regras[situacao].video && regras.perguntar_video && situacao !== "pediu";

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="card px-4 py-4">
          <Medidor rotulo="Seu espaço" usado={usado} limite={MAX_TOTAL_MB} texto={`${decimal(usado)} de ${MAX_TOTAL_MB} MB`} />
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Medidor rotulo="Fotos no total" usado={fotos.length} limite={LIMITES.total.foto} texto={`${fotos.length} de ${LIMITES.total.foto}`} />
            <Medidor rotulo="Fotos da empresa" usado={daEmpresa.length} limite={LIMITES.empresa.foto} texto={`${daEmpresa.length} de ${LIMITES.empresa.foto}`} />
            <Medidor rotulo="Vídeos" usado={videos.length} limite={LIMITES.total.video} texto={`${videos.length} de ${LIMITES.total.video}`} />
          </div>
        </section>

        <Erros lista={errosDe("geral")} />

        <nav aria-label="Onde colocar cada foto" className="card px-4 py-4">
          <h2 className="mb-2.5 text-[14.5px] font-extrabold">Onde colocar cada foto?</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {[
              { href: "#produtos", icone: Package, titulo: "É foto de um produto ou serviço", destino: "Produtos e serviços", texto: "O robô manda quando o cliente pergunta sobre aquele item." },
              { href: "#empresa", icone: Building2, titulo: "É foto do seu negócio", destino: "Sua empresa", texto: "Fachada, equipe, produção. Para quem quer conhecer vocês." },
            ].map((o) => (
              <a key={o.href} href={o.href} className="card-lift flex gap-3 rounded-[12px] border border-border p-3 hover:border-purple">
                <o.icone size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-purple" />
                <span className="text-[12.5px] text-ink-soft">
                  <span className="block text-[13.5px] font-bold text-ink">{o.titulo}</span>
                  Vai em <strong className="text-purple">{o.destino}</strong>. {o.texto}
                </span>
              </a>
            ))}
          </div>
        </nav>

        <section id="produtos" className="card scroll-mt-4 px-4 py-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[14.5px] font-extrabold">
                Produtos e serviços <Ajuda alinhar="centro" texto="A foto fica presa ao item. Assim o robô manda a foto certa, com o nome dele." />
              </h2>
              <p className="text-[12px] text-ink-soft">Até {LIMITES.item.foto} fotos em cada item. Clique no espaço ou arraste a foto.</p>
            </div>
            {itens.length > 0 && <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome…" aria-label="Buscar item" className="input !w-full sm:!w-[230px]" />}
          </div>
          <Erros lista={errosDe("produtos")} />
          {itens.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-purple/50 bg-purple/5 px-4 py-5 text-center">
              <p className="text-[13.5px] font-bold">Primeiro cadastre o produto, depois coloque a foto nele.</p>
              <ol className="mx-auto mb-3 mt-1.5 w-fit text-left text-[12.5px] text-ink-soft">
                <li>1. Cadastre o produto no Catálogo.</li>
                <li>2. Volte para esta tela.</li>
                <li>3. Coloque a foto no espaço dele.</li>
              </ol>
              <Link href="/catalogo" className="btn btn-primary btn-sm inline-flex">Cadastrar produto</Link>
            </div>
          ) : filtrados.length === 0 ? (
            <p className="rounded-[12px] bg-surface-soft px-4 py-5 text-center text-[13px] text-ink-faint">Nenhum item com esse nome.</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,330px),1fr))] gap-3">
              {filtrados.slice(0, mostrar).map((i) => {
                const suas = fotosDo(i.id);
                const vagas = LIMITES.item.foto - suas.length;
                return (
                  <li key={i.id} className={`min-w-0 rounded-[12px] border border-border p-2.5 ${i.id === itemInicial ? "ring-2 ring-purple/50" : ""}`}>
                    <p className="mb-2 flex items-baseline justify-between gap-2 text-[12.5px]">
                      <span className="truncate font-bold" title={i.nome}>{i.nome}</span>
                      <span className="shrink-0 tabular-nums text-ink-faint">{suas.length} de {LIMITES.item.foto}</span>
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {suas.map((a, n) => cartao(a, `Foto ${n + 1}`, false))}
                      {vagas > 0 && (
                        <div className="min-w-0">
                          <Vazio rotulo="Foto" tipo="foto" varios alinhar={suas.length === 0 ? "inicio" : suas.length === 1 ? "centro" : "fim"} dica={`Colocar foto de ${i.nome}`} enviando={enviando === i.id} aoEscolher={(f) => void enviar(i.id, i.id, "foto", f, vagas)} />
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {filtrados.length > mostrar && (
            <button type="button" onClick={() => setMostrar((n) => n + 20)} className="btn btn-secondary btn-sm mx-auto mt-3 flex">Mostrar mais ({filtrados.length - mostrar})</button>
          )}
          {itens.length > 0 && (
            <p className="mt-3 text-[12px] text-ink-soft">
              Não achou o produto? <Link href="/catalogo" className="font-bold text-purple underline-offset-2 hover:underline">Cadastre no Catálogo</Link>.
            </p>
          )}
        </section>

        <section id="empresa" className="card scroll-mt-4 px-4 py-4">
          <h2 className="text-[14.5px] font-extrabold">
            Sua empresa <Ajuda texto="Fotos para apresentar o negócio. Aqui o robô não escolhe um produto específico." />
          </h2>
          <p className="mb-3 text-[12px] text-ink-soft">
            Até {LIMITES.empresa.foto} fotos de fachada, equipe e produção. <strong className="text-ink">Foto de produto não vai aqui:</strong>{" "}
            <a href="#produtos" className="font-bold text-purple underline-offset-2 hover:underline">coloque no produto</a>.
          </p>
          <Erros lista={errosDe("empresa")} />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-3">
            {daEmpresa.map((a) => cartao(a, a.legenda || "Empresa", true))}
            {daEmpresa.length < LIMITES.empresa.foto && (
              <Vazio rotulo="Foto da empresa" tipo="foto" varios dica="Fachada, equipe ou produção. Produto não vai aqui." enviando={enviando === "empresa"} aoEscolher={(f) => void enviar("empresa", null, "foto", f, LIMITES.empresa.foto - daEmpresa.length)} />
            )}
          </div>
          {daEmpresa.length >= LIMITES.empresa.foto && (
            <p role="status" className="mt-3 rounded-[12px] bg-surface-soft px-3 py-2.5 text-[12.5px] font-semibold">
              Esta área está completa ({LIMITES.empresa.foto} de {LIMITES.empresa.foto}). Para trocar, apague uma foto. Se for foto de produto,{" "}
              <a href="#produtos" className="font-bold text-purple underline-offset-2 hover:underline">coloque no produto</a>.
            </p>
          )}
        </section>

        <section className="card px-4 py-4">
          <h2 className="text-[14.5px] font-extrabold">
            Vídeos <Ajuda texto="Antes de enviar, escolha abaixo do espaço se o vídeo é da empresa ou de um produto." />
          </h2>
          <p className="mb-3 text-[12px] text-ink-soft">Até {LIMITES.total.video}, em MP4 com no máximo {MAX_VIDEO_MB} MB. Podem ser da empresa ou de um produto.</p>
          <Erros lista={errosDe("videos")} />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {videos.map((a) => cartao(a, nomeDe(a.itemId), !a.itemId))}
            {videos.length < LIMITES.total.video && (
              <div className="min-w-0">
                <Vazio rotulo="Vídeo" dica="MP4 de até 16 MB" tipo="video" enviando={enviando === "video"} aoEscolher={(f) => void enviar("video", destinoVideo || null, "video", f, 1)} />
                <select value={destinoVideo} onChange={(e) => setSobreVideo(e.target.value)} aria-label="Sobre o que é o vídeo" className="select mt-1 !h-8 w-full !text-[12px]">
                  <option value="">Sobre a empresa</option>
                  {opcoesVideo.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                </select>
              </div>
            )}
          </div>
        </section>

        <section className="card px-4 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[14.5px] font-extrabold">Quando o robô envia</h2>
            <span role="status" className="text-[12px] font-semibold text-teal">{salvo}</span>
          </div>
          <p className="mb-2.5 text-[12px] text-ink-soft">Escolha uma opção pronta ou ligue uma a uma. Toque numa situação para ver na conversa.</p>
          <div role="group" aria-label="Opções prontas" className="mb-3 flex flex-wrap gap-2">
            {PRONTAS.map((o) => (
              <button key={o.rotulo} type="button" aria-pressed={iguais(regras, o.regras)} onClick={() => mudarRegras(structuredClone(o.regras))} className={`btn btn-sm ${iguais(regras, o.regras) ? "btn-primary" : "btn-secondary"}`}>
                {o.rotulo}
              </button>
            ))}
          </div>
          <table className="table-clean">
            <thead>
              <tr>
                <th>Situação</th>
                <th className="w-[72px] !text-center">Foto</th>
                <th className="w-[72px] !text-center">Vídeo</th>
              </tr>
            </thead>
            <tbody>
              {SITUACOES.map((s) => (
                <tr key={s.id} onClick={() => setSituacao(s.id)} className={`cursor-pointer ${situacao === s.id ? "bg-purple/10" : ""}`}>
                  <td>
                    <button type="button" aria-pressed={situacao === s.id} className={`text-left text-[13.5px] font-bold ${situacao === s.id ? "text-purple" : ""}`}>{s.titulo}</button>
                  </td>
                  {(["foto", "video"] as const).map((t) => (
                    <td key={t} className="text-center">
                      <Chave
                        ligada={regras[s.id][t]}
                        rotulo={`${s.titulo}: ${t === "foto" ? "foto" : "vídeo"}`}
                        aoMudar={() => {
                          setSituacao(s.id);
                          mudarRegras({ ...regras, [s.id]: { ...regras[s.id], [t]: !regras[s.id][t] } });
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <label className="!mb-0 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[13.5px] font-bold">
            Perguntar antes de mandar um vídeo que o cliente não pediu
            <input type="checkbox" role="switch" className="toggle" checked={regras.perguntar_video} onChange={() => mudarRegras({ ...regras, perguntar_video: !regras.perguntar_video })} />
          </label>
        </section>

        <section className="card px-4 py-4 text-[12.5px] text-ink-soft">
          <h2 className="mb-1.5 text-[14.5px] font-extrabold text-ink">O robô sempre segue</h2>
          <ul className="flex list-disc flex-col gap-1 pl-4">
            <li>Não repete a mesma foto ou vídeo na conversa, salvo se o cliente pedir.</li>
            <li>No máximo {MAX_ENVIO_POR_RESPOSTA} arquivos por resposta.</li>
            <li>A legenda do produto usa o nome e o preço do catálogo.</li>
            <li>Sem arquivo cadastrado, ele não promete enviar.</li>
            <li>No modo “sugerir e aprovar”, os arquivos não são enviados.</li>
          </ul>
          <details className="mt-3 border-t border-border pt-3">
            <summary className="cursor-pointer text-[13px] font-bold text-ink">Como fazer uma boa foto e um bom vídeo</summary>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
              <li>Luz natural, de lado. Evite flash.</li>
              <li>Um produto por foto, ocupando quase todo o quadro. As fotos ficam leves sozinhas.</li>
              <li>Vídeo em pé, de 20 a 40 segundos.</li>
              <li>Se o vídeo não for aceito, envie para você mesmo no WhatsApp, salve e use o arquivo salvo.</li>
              <li>Envie só material seu. Quem aparece precisa ter autorizado.</li>
            </ul>
          </details>
        </section>
      </div>

      <aside className="card overflow-hidden lg:sticky lg:top-4">
        <p className="border-b border-border px-4 py-3 text-[13.5px] font-extrabold">Prévia no WhatsApp</p>
        <div className="flex min-h-[300px] flex-col gap-2 bg-surface-soft p-3 text-[13px]" aria-live="polite">
          <p className="max-w-[85%] self-end rounded-[12px] bg-[#d9fdd3] px-3 py-2 text-[#14121b]">{conversa[situacao][0]}</p>
          <p className="max-w-[85%] self-start rounded-[12px] bg-surface px-3 py-2">{conversa[situacao][1]}</p>
          {(["foto", "video"] as const).map((t) => {
            if (!regras[situacao][t]) return null;
            if (t === "video" && oferece) return <p key={t} className="max-w-[85%] self-start rounded-[12px] bg-surface px-3 py-2">Quer ver um vídeo também?</p>;
            const a = arquivoEx(t);
            return (
              <div key={t} className="w-[210px] max-w-[85%] self-start rounded-[12px] bg-surface p-1.5">
                {a && t === "foto" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.url} alt={legendaEx} className="h-[130px] w-full rounded-[8px] object-cover" />
                ) : a ? (
                  <video src={`${a.url}#t=0.1`} preload="metadata" className="h-[130px] w-full rounded-[8px] object-cover" />
                ) : (
                  <div className="flex h-[110px] items-center justify-center rounded-[8px] border border-dashed border-border px-2 text-center text-[11.5px] font-semibold text-ink-faint">
                    {t === "foto" ? "Sem foto: nada é enviado" : "Sem vídeo: nada é enviado"}
                  </div>
                )}
                {a && <p className="px-1.5 py-1">{legendaEx}</p>}
              </div>
            );
          })}
        </div>
        <div className="px-4 py-3 text-[12px] text-ink-soft">
          {regras[situacao].foto || regras[situacao].video ? "Exemplo do que o cliente recebe." : "Foto e vídeo desligados aqui: o robô responde só com texto."}
          <Link href="/robo/simulador" className="mt-1 block font-bold text-purple underline-offset-2 hover:underline">Conversar no simulador</Link>
        </div>
      </aside>
    </div>
  );
}

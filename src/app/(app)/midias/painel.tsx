"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BUCKET_MIDIAS, LIMITES, MAX_TOTAL_MB, MAX_VIDEO_MB, type TipoMidia } from "@/lib/midias";
import { prepararArquivo } from "@/lib/midias-arquivo";

export type Item = { id: string; nome: string; categoria: string | null };
export type Arquivo = { id: string; tipo: TipoMidia; path: string; legenda: string; tamanho: number; itemId: string | null; url: string };

const MB = 1048576;

function mensagemDoBanco(msg: string): string {
  if (msg.includes("midia_limite_item")) return "limite de arquivos deste espaço atingido.";
  if (msg.includes("midia_limite_total")) return `o espaço de ${MAX_TOTAL_MB} MB do seu negócio está cheio.`;
  if (msg.includes("midia_formato_ou_tamanho")) return "formato ou tamanho não aceito.";
  return "não consegui salvar agora. Tente de novo.";
}

/** Um espaço (empresa ou item do catálogo): arrasta, solta e pronto. */
function Espaco({ tenantId, itemId, titulo, detalhe, arquivos, destaque = false }: { tenantId: string; itemId: string | null; titulo: string; detalhe?: string; arquivos: Arquivo[]; destaque?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const ocupado = useRef(false);
  const [andamento, setAndamento] = useState("");
  const [erros, setErros] = useState<string[]>([]);
  const [sobre, setSobre] = useState(false);
  const [confirmar, setConfirmar] = useState<string | null>(null);

  const limite = itemId ? LIMITES.item : LIMITES.empresa;
  const fotos = arquivos.filter((a) => a.tipo === "foto").length;
  const videos = arquivos.filter((a) => a.tipo === "video").length;
  const cheio = fotos >= limite.foto && videos >= limite.video;

  async function enviar(lista: FileList | null) {
    if (!lista?.length || ocupado.current) return;
    ocupado.current = true;
    setErros([]);
    const sb = createClient();
    const contagem = { foto: fotos, video: videos };
    const falhas: string[] = [];
    const arquivosEscolhidos = Array.from(lista);
    for (const [n, f] of arquivosEscolhidos.entries()) {
      setAndamento(`Enviando ${n + 1} de ${arquivosEscolhidos.length}…`);
      try {
        const pronto = await prepararArquivo(f);
        if (contagem[pronto.tipo] >= limite[pronto.tipo]) {
          throw new Error(`aqui cabem ${limite[pronto.tipo]} ${pronto.tipo === "foto" ? "fotos" : "vídeo(s)"}. Apague um para trocar.`);
        }
        const path = `${tenantId}/${crypto.randomUUID()}.${pronto.extensao}`;
        const subida = await sb.storage.from(BUCKET_MIDIAS).upload(path, pronto.blob, { contentType: pronto.mime, cacheControl: "31536000" });
        if (subida.error) throw new Error("não consegui enviar o arquivo. Confira a internet e tente de novo.");
        const registro = await sb.from("midias").insert({ tenant_id: tenantId, product_id: itemId, tipo: pronto.tipo, path });
        if (registro.error) {
          await sb.storage.from(BUCKET_MIDIAS).remove([path]);
          throw new Error(mensagemDoBanco(registro.error.message));
        }
        contagem[pronto.tipo]++;
      } catch (e) {
        falhas.push(`${f.name}: ${e instanceof Error ? e.message : "falhou."}`);
      }
    }
    setErros(falhas);
    setAndamento("");
    ocupado.current = false;
    if (input.current) input.current.value = "";
    router.refresh();
  }

  async function apagar(a: Arquivo) {
    setConfirmar(null);
    const sb = createClient();
    const arquivo = await sb.storage.from(BUCKET_MIDIAS).remove([a.path]);
    const linha = arquivo.error ? arquivo : await sb.from("midias").delete().eq("id", a.id);
    if (linha.error) setErros(["Não consegui apagar agora. Tente de novo."]);
    router.refresh();
  }

  async function salvarLegenda(a: Arquivo, legenda: string) {
    const texto = legenda.trim();
    if (texto === a.legenda) return;
    const r = await createClient().from("midias").update({ legenda: texto || null }).eq("id", a.id);
    if (r.error) setErros(["Não consegui salvar a legenda. Tente de novo."]);
    else router.refresh();
  }

  return (
    <section
      id={itemId ?? "empresa"}
      onDragOver={(e) => {
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setSobre(false);
        void enviar(e.dataTransfer.files);
      }}
      className={`card px-4 py-4 ${sobre ? "outline-2 outline-dashed outline-purple" : ""} ${destaque ? "ring-2 ring-purple/40" : ""}`}
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-[14.5px] font-extrabold">{titulo}</h2>
          {detalhe && <p className="text-[12px] text-ink-soft">{detalhe}</p>}
        </div>
        <p className="text-[12px] text-ink-faint">
          {fotos}/{limite.foto} fotos · {videos}/{limite.video} {limite.video === 1 ? "vídeo" : "vídeos"}
        </p>
      </div>

      <div className="flex flex-wrap items-start gap-3">
        {arquivos.map((a) => (
          <figure key={a.id} className="w-[132px]">
            <div className="h-[132px] w-[132px] overflow-hidden rounded-[12px] border border-border bg-surface-soft">
              {a.tipo === "foto" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.url} alt={a.legenda || titulo} loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <video src={`${a.url}#t=0.1`} controls preload="metadata" className="h-full w-full object-cover" />
              )}
            </div>
            {!itemId && (
              <input
                defaultValue={a.legenda}
                onBlur={(e) => void salvarLegenda(a, e.target.value)}
                maxLength={200}
                placeholder="O que é? Ex.: fachada"
                aria-label="Legenda"
                className="input mt-1.5 !h-8 w-full !text-[12px]"
              />
            )}
            <figcaption className="mt-1 flex items-center justify-between text-[11px] text-ink-faint">
              <span>{a.tamanho >= MB ? `${(a.tamanho / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(a.tamanho / 1024))} KB`}</span>
              {confirmar === a.id ? (
                <button type="button" onClick={() => void apagar(a)} className="font-bold text-coral">Confirmar?</button>
              ) : (
                <button type="button" onClick={() => setConfirmar(a.id)} className="font-semibold hover:text-coral">Apagar</button>
              )}
            </figcaption>
          </figure>
        ))}

        {!cheio && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={Boolean(andamento)}
            className="flex h-[132px] w-[132px] flex-col items-center justify-center gap-1 rounded-[12px] border-2 border-dashed border-border px-2 text-center text-[12px] font-semibold text-ink-soft hover:border-purple hover:text-purple disabled:opacity-60"
          >
            {andamento || (
              <>
                <span className="text-[24px] leading-none">+</span>
                Foto ou vídeo
                <span className="text-[10.5px] font-normal text-ink-faint">clique ou arraste</span>
              </>
            )}
          </button>
        )}
      </div>
      <input ref={input} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,video/mp4" onChange={(e) => void enviar(e.target.files)} />
      {erros.length > 0 && (
        <ul role="alert" className="mt-3 flex flex-col gap-1 text-[12.5px] font-semibold text-coral">
          {erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function PainelMidias({ tenantId, itens, arquivos, itemInicial }: { tenantId: string; itens: Item[]; arquivos: Arquivo[]; itemInicial: string | null }) {
  const [busca, setBusca] = useState("");
  const [mostrar, setMostrar] = useState(12);
  const usado = arquivos.reduce((s, a) => s + a.tamanho, 0) / MB;
  const doItem = (id: string | null) => arquivos.filter((a) => a.itemId === id);

  const norm = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  // Primeiro o item que veio do catálogo, depois os que já têm arquivo, depois o resto.
  const ordem = (i: Item) => (i.id === itemInicial ? 0 : doItem(i.id).length ? 1 : 2);
  const filtrados = itens
    .filter((i) => norm(`${i.nome} ${i.categoria ?? ""}`).includes(norm(busca)))
    .sort((a, b) => ordem(a) - ordem(b));

  return (
    <div className="flex flex-col gap-4">
      <div className="card px-4 py-3">
        <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-[12.5px]">
          <span className="font-bold">Espaço usado: {usado.toFixed(1)} de {MAX_TOTAL_MB} MB</span>
          <span className="text-ink-faint">Fotos JPG, PNG ou WEBP (ficam leves automaticamente) · Vídeo MP4 até {MAX_VIDEO_MB} MB</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-surface-soft">
          <div className="h-full rounded-full bg-[linear-gradient(90deg,#2fbf9f,#8b7fe8)]" style={{ width: `${Math.min(100, (usado / MAX_TOTAL_MB) * 100)}%` }} />
        </div>
        <p className="mt-2 text-[12px] text-ink-soft">Envie só material seu. Quem aparece nas fotos e vídeos precisa ter autorizado.</p>
      </div>

      <Espaco tenantId={tenantId} itemId={null} titulo="Sua empresa" detalhe="Fachada, produção, equipe, vídeo de apresentação." arquivos={doItem(null)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-extrabold">Produtos e serviços</h2>
        {itens.length > 0 && (
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome…" aria-label="Buscar item" className="input w-full sm:w-[260px]" />
        )}
      </div>

      {itens.length === 0 ? (
        <p className="card px-4 py-5 text-center text-[13px] text-ink-soft">
          Cadastre os produtos no{" "}
          <Link href="/catalogo" className="font-bold text-purple underline-offset-2 hover:underline">Catálogo</Link>{" "}
          para colocar fotos em cada um.
        </p>
      ) : filtrados.length === 0 ? (
        <p className="card px-4 py-5 text-center text-[13px] text-ink-faint">Nenhum item com esse nome.</p>
      ) : (
        filtrados.slice(0, mostrar).map((i) => (
          <Espaco key={i.id} tenantId={tenantId} itemId={i.id} titulo={i.nome} detalhe={i.categoria ?? undefined} arquivos={doItem(i.id)} destaque={i.id === itemInicial} />
        ))
      )}
      {filtrados.length > mostrar && (
        <button type="button" onClick={() => setMostrar((n) => n + 20)} className="btn btn-secondary btn-md self-center">Mostrar mais ({filtrados.length - mostrar})</button>
      )}
    </div>
  );
}

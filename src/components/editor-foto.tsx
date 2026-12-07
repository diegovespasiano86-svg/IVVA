"use client";

import { Check, Crop, Pencil, RotateCw, Star, Undo2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import Portal from "@/components/portal";

/* Editor de foto no estilo do Instagram: escolhe o formato, arrasta para centralizar,
   aproxima/afasta e gira. Devolve um arquivo JPG já cortado; quem chama decide onde salvar. */

type Formato = { id: string; rotulo: string; proporcao: number | null };
const FORMATOS: Formato[] = [
  { id: "quadrado", rotulo: "Quadrado", proporcao: 1 },
  { id: "retrato", rotulo: "Retrato 4:5", proporcao: 4 / 5 },
  { id: "paisagem", rotulo: "Paisagem 16:9", proporcao: 16 / 9 },
  { id: "original", rotulo: "Original", proporcao: null },
];
const ZOOM_MAX = 4;
const LADO_MAX = 1600;

/** Gira o bitmap em passos de 90° e devolve um canvas pronto para desenhar. */
function girado(img: ImageBitmap, giro: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const deitado = giro % 180 !== 0;
  c.width = deitado ? img.height : img.width;
  c.height = deitado ? img.width : img.height;
  const d = c.getContext("2d")!;
  d.translate(c.width / 2, c.height / 2);
  d.rotate((giro * Math.PI) / 180);
  d.drawImage(img, -img.width / 2, -img.height / 2);
  return c;
}

export default function EditorFoto({ fonte, titulo = "Editar foto", aoSalvar, aoFechar }: { fonte: Blob; titulo?: string; aoSalvar: (arquivo: File) => Promise<void> | void; aoFechar: () => void }) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [erro, setErro] = useState("");
  const [giro, setGiro] = useState(0);
  const [imagem, setImagem] = useState<{ canvas: HTMLCanvasElement; url: string } | null>(null);
  const [formato, setFormato] = useState<Formato>(FORMATOS[0]);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [arrastando, setArrastando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [largura, setLargura] = useState(420);
  const toque = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // Abre a foto respeitando a orientação da câmera.
  useEffect(() => {
    let vivo = true;
    createImageBitmap(fonte, { imageOrientation: "from-image" })
      .then((b) => (vivo ? setBitmap(b) : b.close()))
      .catch(() => setErro("Não consegui abrir esta foto para editar."));
    return () => {
      vivo = false;
    };
  }, [fonte]);
  useEffect(() => () => bitmap?.close(), [bitmap]);

  // A cada giro, prepara a versão girada para mostrar na tela.
  useEffect(() => {
    if (!bitmap) return;
    const canvas = girado(bitmap, giro);
    let url = "";
    canvas.toBlob((b) => {
      if (!b) return;
      url = URL.createObjectURL(b);
      setImagem({ canvas, url });
    }, "image/jpeg", 0.9);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [bitmap, giro]);

  useEffect(() => {
    const medir = () => setLargura(Math.min(440, window.innerWidth - 48));
    medir();
    window.addEventListener("resize", medir);
    const aoTeclar = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", aoTeclar);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [aoFechar]);

  const iw = imagem?.canvas.width ?? 1;
  const ih = imagem?.canvas.height ?? 1;
  const proporcao = formato.proporcao ?? iw / ih;
  // O quadro cabe na tela: largo demais diminui a largura, alto demais diminui a altura.
  const alturaMax = typeof window === "undefined" ? 440 : Math.min(440, window.innerHeight - 300);
  const W = Math.round(Math.min(largura, alturaMax * proporcao));
  const H = Math.round(W / proporcao);
  const escala = Math.max(W / iw, H / ih) * zoom;

  const limitar = useCallback(
    (q: { x: number; y: number }) => {
      const mx = Math.max(0, (iw * escala - W) / 2);
      const my = Math.max(0, (ih * escala - H) / 2);
      return { x: Math.min(mx, Math.max(-mx, q.x)), y: Math.min(my, Math.max(-my, q.y)) };
    },
    [escala, iw, ih, W, H],
  );

  // Mudou formato, giro ou zoom: a foto continua cobrindo o quadro.
  const p = limitar(pos);

  function centralizar() {
    setZoom(1);
    setPos({ x: 0, y: 0 });
  }

  async function salvar() {
    if (!imagem || salvando) return;
    setSalvando(true);
    setErro("");
    const esquerda = W / 2 + p.x - (iw * escala) / 2;
    const topo = H / 2 + p.y - (ih * escala) / 2;
    const sw = W / escala;
    const sh = H / escala;
    const reduz = Math.min(1, LADO_MAX / Math.max(sw, sh));
    const saida = document.createElement("canvas");
    saida.width = Math.max(1, Math.round(sw * reduz));
    saida.height = Math.max(1, Math.round(sh * reduz));
    const d = saida.getContext("2d")!;
    d.fillStyle = "#fff";
    d.fillRect(0, 0, saida.width, saida.height);
    d.drawImage(imagem.canvas, -esquerda / escala, -topo / escala, sw, sh, 0, 0, saida.width, saida.height);
    const blob = await new Promise<Blob | null>((ok) => saida.toBlob(ok, "image/jpeg", 0.9));
    if (!blob) {
      setErro("Não consegui preparar a foto. Tente de novo.");
      setSalvando(false);
      return;
    }
    try {
      await aoSalvar(new File([blob], "foto-editada.jpg", { type: "image/jpeg" }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui salvar. Tente de novo.");
      setSalvando(false);
    }
  }

  return (
    <Portal>
      <div className="fixed inset-0 z-[90] flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label={titulo}>
        <button type="button" className="absolute inset-0 bg-ink-deep/75" aria-label="Fechar sem salvar" onClick={aoFechar} />
        <div className="relative w-full max-w-[488px] rounded-[18px] bg-surface p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <p className="flex items-center gap-2 text-[15px] font-extrabold"><Crop size={17} aria-hidden="true" className="text-purple" />{titulo}</p>
            <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded-full p-1.5 text-ink-soft hover:bg-surface-soft"><X size={18} /></button>
          </div>

          <div role="radiogroup" aria-label="Formato" className="mb-3 flex flex-wrap justify-center gap-1.5">
            {FORMATOS.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={formato.id === f.id} onClick={() => setFormato(f)} className={`btn btn-sm ${formato.id === f.id ? "btn-primary" : "btn-secondary"}`}>{f.rotulo}</button>
            ))}
          </div>

          <div className="flex justify-center">
            <div
              className={`relative touch-none select-none overflow-hidden rounded-[12px] bg-black ${arrastando ? "cursor-grabbing" : "cursor-grab"}`}
              style={{ width: W, height: H }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                toque.current = { x: e.clientX, y: e.clientY, px: p.x, py: p.y };
                setArrastando(true);
              }}
              onPointerMove={(e) => {
                const t = toque.current;
                if (t) setPos(limitar({ x: t.px + e.clientX - t.x, y: t.py + e.clientY - t.y }));
              }}
              onPointerUp={() => {
                toque.current = null;
                setArrastando(false);
              }}
              onPointerCancel={() => {
                toque.current = null;
                setArrastando(false);
              }}
              onWheel={(e) => setZoom((z) => Math.min(ZOOM_MAX, Math.max(1, z - e.deltaY * 0.0015)))}
            >
              {imagem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imagem.url}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute max-w-none"
                  style={{ width: iw * escala, height: ih * escala, left: W / 2 + p.x - (iw * escala) / 2, top: H / 2 + p.y - (ih * escala) / 2 }}
                />
              ) : (
                <p className="flex h-full items-center justify-center text-[13px] font-semibold text-white/80">{erro || "Abrindo a foto…"}</p>
              )}
              {/* Grade de terços, como no Instagram, para ajudar a centralizar. */}
              <div aria-hidden="true" className={`pointer-events-none absolute inset-0 transition-opacity ${arrastando ? "opacity-100" : "opacity-40"}`}>
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/70" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/70" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/70" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/70" />
              </div>
            </div>
          </div>
          <p className="mt-1.5 text-center text-[11.5px] text-ink-faint">Arraste a foto para centralizar. Use a barra (ou a rodinha do mouse) para aproximar.</p>

          <div className="mt-3 flex items-center gap-2">
            <button type="button" aria-label="Afastar" onClick={() => setZoom((z) => Math.max(1, z - 0.25))} className="rounded-full p-1.5 text-ink-soft hover:bg-surface-soft"><ZoomOut size={18} /></button>
            <input type="range" min={1} max={ZOOM_MAX} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Aproximar" className="flex-1 accent-[#6d5be0]" />
            <button type="button" aria-label="Aproximar" onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + 0.25))} className="rounded-full p-1.5 text-ink-soft hover:bg-surface-soft"><ZoomIn size={18} /></button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setGiro((g) => (g + 90) % 360)} className="btn btn-secondary btn-sm"><RotateCw size={14} aria-hidden="true" /> Girar</button>
              <button type="button" onClick={centralizar} className="btn btn-secondary btn-sm"><Undo2 size={14} aria-hidden="true" /> Centralizar</button>
            </div>
            <div className="flex gap-1.5">
              <button type="button" onClick={aoFechar} className="btn btn-secondary btn-sm">Cancelar</button>
              <button type="button" disabled={!imagem || salvando} onClick={() => void salvar()} className="btn btn-primary btn-sm disabled:opacity-60"><Check size={14} aria-hidden="true" /> {salvando ? "Salvando…" : "Salvar foto"}</button>
            </div>
          </div>
          {erro && imagem && <p role="alert" className="mt-2 text-[12px] font-semibold text-coral">{erro}</p>}
        </div>
      </div>
    </Portal>
  );
}

/** Botões redondos no canto de baixo da foto: estrela (capa), lápis (editar) e X (excluir).
 *  Com `aoCapa`, a foto escolhida ganha contorno e o selo "Capa". */
export function AcoesFoto({ aoEditar, aoExcluir, aoCapa, capa, confirmando, rotulo = "foto", tamanho = "md" }: { aoEditar?: () => void; aoExcluir: () => void; aoCapa?: () => void; capa?: boolean; confirmando?: boolean; rotulo?: string; tamanho?: "sm" | "md" }) {
  const botao = tamanho === "sm" ? "h-5 w-5" : "h-7 w-7";
  const icone = tamanho === "sm" ? 11 : 14;
  return (
    <>
    {aoCapa && capa && (
      <>
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] ring-[3px] ring-inset ring-purple" />
        <span title="Capa: é a primeira foto que o cliente recebe" className={`pointer-events-none absolute left-1 top-1 z-10 flex items-center gap-0.5 rounded-full bg-purple font-extrabold text-white shadow ${tamanho === "sm" ? "px-1.5 text-[9px]" : "px-2 py-0.5 text-[10.5px]"}`}>
          <Star size={tamanho === "sm" ? 8 : 10} fill="currentColor" aria-hidden="true" /> Capa
        </span>
      </>
    )}
    <div className={`absolute bottom-1 right-1 z-10 flex ${tamanho === "sm" ? "gap-0.5" : "gap-1"}`}>
      {aoCapa && !confirmando && (
        <button type="button" onClick={(e) => { e.stopPropagation(); if (!capa) aoCapa(); }} aria-pressed={Boolean(capa)} aria-label={capa ? `Capa atual: ${rotulo}` : `Usar como capa: ${rotulo}`} title={capa ? "Esta é a capa: a primeira foto que o cliente recebe" : "Usar como capa (primeira foto enviada)"} className={`flex ${botao} items-center justify-center rounded-full text-white shadow transition-transform hover:scale-110 ${capa ? "bg-purple" : "bg-black/70 hover:bg-purple"}`}>
          <Star size={icone} fill={capa ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      )}
      {aoEditar && (
        <button type="button" onClick={(e) => { e.stopPropagation(); aoEditar(); }} aria-label={`Editar ${rotulo}: cortar e centralizar`} title="Editar: cortar e centralizar" className={`flex ${botao} items-center justify-center rounded-full bg-black/70 text-white shadow transition-transform hover:scale-110 hover:bg-purple`}>
          <Pencil size={icone} aria-hidden="true" />
        </button>
      )}
      <button type="button" onClick={(e) => { e.stopPropagation(); aoExcluir(); }} aria-label={confirmando ? `Confirmar: excluir ${rotulo}` : `Excluir ${rotulo}`} title={confirmando ? "Clique de novo para excluir" : "Excluir"} className={`flex ${confirmando ? "h-7 px-2 text-[11px] font-bold" : botao} items-center justify-center gap-1 rounded-full text-white shadow transition-transform hover:scale-110 ${confirmando ? "bg-coral" : "bg-black/70 hover:bg-coral"}`}>
        <X size={icone} aria-hidden="true" />{confirmando && "Excluir?"}
      </button>
    </div>
    </>
  );
}

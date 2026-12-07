"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";

const CHAVE = "ivva-som-mensagem";
const EVENTO = "ivva-som-mensagem-mudou";

function assinar(cb: () => void) {
  window.addEventListener(EVENTO, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENTO, cb);
    window.removeEventListener("storage", cb);
  };
}
// Ligado por padrão: só fica desligado se a pessoa desligou.
function ler(): boolean {
  try {
    return localStorage.getItem(CHAVE) !== "0";
  } catch {
    return true;
  }
}

type Nota = { t: number; f: number; d?: number; tipo?: OscillatorType; v?: number };
export const SONS: { id: string; nome: string; notas: Nota[] }[] = [
  { id: "pop", nome: "Pop", notas: [{ t: 0, f: 660, d: 0.12, v: 0.32 }, { t: 0.09, f: 990, d: 0.16, v: 0.3 }] },
  { id: "gota", nome: "Gota", notas: [{ t: 0, f: 1400, d: 0.16, v: 0.3 }, { t: 0.05, f: 900, d: 0.22, v: 0.22 }] },
  { id: "sino", nome: "Sino", notas: [{ t: 0, f: 1318, d: 0.7, v: 0.22 }, { t: 0, f: 2637, d: 0.45, v: 0.08 }] },
  { id: "campainha", nome: "Campainha", notas: [{ t: 0, f: 784, d: 0.35, v: 0.26 }, { t: 0.32, f: 622, d: 0.5, v: 0.26 }] },
  { id: "subida", nome: "Subida", notas: [{ t: 0, f: 523, d: 0.14, v: 0.26 }, { t: 0.11, f: 659, d: 0.14, v: 0.26 }, { t: 0.22, f: 784, d: 0.24, v: 0.28 }] },
  { id: "suave", nome: "Suave", notas: [{ t: 0, f: 523, d: 0.6, v: 0.16 }, { t: 0, f: 659, d: 0.6, v: 0.14 }, { t: 0, f: 784, d: 0.6, v: 0.12 }] },
];
const CHAVE_SOM = "ivva-som-mensagem-tipo";

function lerTipo(): string {
  try {
    const v = localStorage.getItem(CHAVE_SOM);
    return SONS.some((x) => x.id === v) ? (v as string) : "pop";
  } catch {
    return "pop";
  }
}

/** Sons criados aqui mesmo, sem arquivo. */
function tocar(ctxRef: { current: AudioContext | null }, id: string = lerTipo()) {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (ctxRef.current ??= new AC());
    if (ctx.state === "suspended") void ctx.resume();
    const som = SONS.find((x) => x.id === id) ?? SONS[0];
    som.notas.forEach(({ t, f, d = 0.2, tipo = "sine", v = 0.28 }) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = tipo;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(v, ctx.currentTime + t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + d);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + d + 0.02);
    });
  } catch {
    /* sem som neste aparelho */
  }
}

/**
 * Botão de som no topo: com o robô ligado, toca um aviso quando chega mensagem de cliente.
 * Confere a cada 8 segundos. A primeira conferência só guarda o ponto de partida (não toca ao abrir o app).
 */
export default function SomMensagem() {
  const ligado = useSyncExternalStore(assinar, ler, () => true);
  const tipo = useSyncExternalStore(assinar, lerTipo, () => "pop");
  const [menu, setMenu] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const ctx = useRef<AudioContext | null>(null);
  const ultimo = useRef<string | null | undefined>(undefined);
  const ligadoRef = useRef(ligado);
  useEffect(() => {
    ligadoRef.current = ligado;
  }, [ligado]);

  // Navegadores só liberam som depois de um toque na página: destrava no primeiro.
  useEffect(() => {
    const liberar = () => {
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        const c = (ctx.current ??= new AC());
        if (c.state === "suspended") void c.resume();
      } catch {}
    };
    window.addEventListener("pointerdown", liberar, { once: true });
    return () => window.removeEventListener("pointerdown", liberar);
  }, []);

  useEffect(() => {
    let parou = false;
    async function conferir() {
      try {
        const r = await fetch("/api/conversas/ultima", { cache: "no-store" });
        if (!r.ok || parou) return;
        const { id } = (await r.json()) as { id: string | null };
        if (ultimo.current === undefined) {
          ultimo.current = id;
          return;
        }
        if (id && id !== ultimo.current) {
          ultimo.current = id;
          if (ligadoRef.current) tocar(ctx);
        }
      } catch {
        /* sem rede: tenta de novo no próximo ciclo */
      }
    }
    void conferir();
    const t = setInterval(conferir, 8000);
    return () => {
      parou = true;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", fora);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const alternar = useCallback(() => {
    const novo = !ligadoRef.current;
    try {
      localStorage.setItem(CHAVE, novo ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event(EVENTO));
    if (novo) tocar(ctx);
  }, []);

  const escolher = (id: string) => {
    try {
      localStorage.setItem(CHAVE_SOM, id);
      localStorage.setItem(CHAVE, "1");
    } catch {}
    window.dispatchEvent(new Event(EVENTO));
    tocar(ctx, id);
  };

  return (
    <div ref={caixa} className="relative">
      <button
        type="button"
        onClick={() => setMenu((m) => !m)}
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={ligado ? "Som de mensagem nova ligado. Abrir opções" : "Som de mensagem nova desligado. Abrir opções"}
        title={ligado ? "Som de mensagem nova: ligado" : "Som de mensagem nova: desligado"}
        className="flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10"
      >
        {ligado ? <Volume2 size={19} /> : <VolumeX size={19} />}
      </button>
      {menu && (
        <div role="menu" className="absolute right-0 top-10 z-[65] w-[230px] rounded-2xl border border-border bg-surface p-1.5 text-left text-ink shadow-[0_24px_48px_-16px_rgba(20,18,27,0.45)]">
          <button type="button" role="menuitemcheckbox" aria-checked={ligado} onClick={alternar} className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13.5px] font-bold hover:bg-surface-soft">
            Som de mensagem nova
            <span className={`rounded-full px-2 py-0.5 text-[11.5px] ${ligado ? "bg-[#d9f5ec] text-[#0b6b53]" : "bg-surface-soft text-ink-soft"}`}>{ligado ? "Ligado" : "Desligado"}</span>
          </button>
          <div className="my-1 border-t border-border" />
          <p className="px-3 pb-1 pt-0.5 text-[12px] font-semibold text-ink-soft">Escolha o som (toca ao clicar)</p>
          {SONS.map((s) => (
            <button key={s.id} type="button" role="menuitemradio" aria-checked={tipo === s.id} onClick={() => escolher(s.id)} className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13.5px] font-semibold hover:bg-surface-soft">
              {s.nome}
              {tipo === s.id && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

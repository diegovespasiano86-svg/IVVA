"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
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

/** Dois toques curtos e suaves, no estilo de aviso de mensagem. Som criado aqui mesmo, sem arquivo. */
function tocar(ctxRef: { current: AudioContext | null }) {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (ctxRef.current ??= new AC());
    if (ctx.state === "suspended") void ctx.resume();
    [
      { t: 0, f: 784 },
      { t: 0.13, f: 1047 },
    ].forEach(({ t, f }) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.24);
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
  const ctx = useRef<AudioContext | null>(null);
  const ultimo = useRef<string | null | undefined>(undefined);
  const ligadoRef = useRef(ligado);
  ligadoRef.current = ligado;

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

  const alternar = useCallback(() => {
    const novo = !ligadoRef.current;
    try {
      localStorage.setItem(CHAVE, novo ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event(EVENTO));
    if (novo) tocar(ctx);
  }, []);

  return (
    <button
      type="button"
      onClick={alternar}
      aria-pressed={ligado}
      aria-label={ligado ? "Som de mensagem nova ligado. Clique para desligar" : "Som de mensagem nova desligado. Clique para ligar"}
      title={ligado ? "Som de mensagem nova: ligado" : "Som de mensagem nova: desligado"}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10"
    >
      {ligado ? <Volume2 size={19} /> : <VolumeX size={19} />}
    </button>
  );
}

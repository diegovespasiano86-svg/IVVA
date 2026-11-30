"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pause, Play } from "lucide-react";
import { VOZES, type VozId } from "@/lib/vozes";

/** O dono ouve cada voz e só depois de ouvir consegue escolher. A escolha vale ao salvar a personalidade. */
export default function EscolhaVoz({ inicial }: { inicial: VozId }) {
  const [escolhida, setEscolhida] = useState<VozId>(inicial);
  const [ouvidas, setOuvidas] = useState<VozId[]>([]);
  const [tocando, setTocando] = useState<VozId | null>(null);
  const [carregando, setCarregando] = useState<VozId | null>(null);
  const [aviso, setAviso] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  function ouvir(id: VozId) {
    audio.current?.pause();
    setAviso("");
    if (tocando === id) {
      setTocando(null);
      return;
    }
    const a = new Audio(`/api/robo/voz-amostra?voz=${id}`);
    audio.current = a;
    setCarregando(id);
    setTocando(null);
    const falhou = () => {
      if (audio.current !== a) return;
      setCarregando(null);
      setTocando(null);
      setAviso("Não consegui tocar essa voz agora. Tente de novo em instantes.");
    };
    a.onplaying = () => {
      if (audio.current !== a) return;
      setCarregando(null);
      setTocando(id);
      setOuvidas((l) => (l.includes(id) ? l : [...l, id]));
    };
    a.onended = () => setTocando(null);
    a.onerror = falhou;
    a.play().catch(falhou);
  }

  return (
    <div>
      <input type="hidden" name="voz_timbre" value={escolhida} />
      <div className="grid gap-2 sm:grid-cols-2">
        {VOZES.map((v) => {
          const atual = escolhida === v.id;
          const liberada = ouvidas.includes(v.id);
          return (
            <div key={v.id} className={`rounded-[10px] border px-3 py-2.5 ${atual ? "border-purple bg-purple/5" : "border-border"}`}>
              <p className={`mb-2 text-[12.5px] font-bold ${atual ? "text-purple" : "text-ink"}`}>{v.nome}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => ouvir(v.id)} aria-label={`Ouvir a voz ${v.nome}`}>
                  {tocando === v.id ? <Pause size={14} /> : <Play size={14} />}
                  {carregando === v.id ? "Carregando…" : tocando === v.id ? "Parar" : "Ouvir"}
                </button>
                {atual ? (
                  <span className="inline-flex items-center gap-1 text-[12px] font-bold text-purple">
                    <Check size={14} /> Escolhida
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm disabled:opacity-40"
                    disabled={!liberada}
                    title={liberada ? "Usar esta voz" : "Ouça a voz antes de escolher"}
                    onClick={() => setEscolhida(v.id)}
                  >
                    Escolher
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {aviso && <p role="status" className="mt-1.5 text-[12px] font-semibold text-coral">{aviso}</p>}
      <p className="mt-1.5 text-[11px] text-ink-faint">
        Ouça antes de escolher e depois clique em Salvar personalidade. A voz é usada quando a ivva responde em áudio (Meu robô,
        Automações, nos planos Profissional e Completo).
      </p>
    </div>
  );
}

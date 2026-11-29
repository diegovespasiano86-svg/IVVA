"use client";

import { useState } from "react";
import { Globe, Mic, PenLine } from "lucide-react";
import EscreverItem from "./escrever-item";
import EntrevistaAudio from "./entrevista-audio";
import LerSite from "./ler-site";

const FORMAS = [
  { id: "escrever", rotulo: "Escrever um item", icone: PenLine, dica: "Uma informação por vez. Ex: “Corte + barba custa R$ 80 e leva 40 minutos.”", Corpo: EscreverItem },
  { id: "falar", rotulo: "Gravar áudio", icone: Mic, dica: "Prefere contar do que escrever? Grave um áudio falando do negócio.", Corpo: EntrevistaAudio },
  { id: "site", rotulo: "Ler meu site", icone: Globe, dica: "Já tem um site com serviços, preços e horários? A ivva lê a página e sugere os itens para você revisar.", Corpo: LerSite },
] as const;

/** Outras formas de ensinar: abre uma por vez. */
export default function OutrasFormas() {
  const [aberta, setAberta] = useState<string | null>(null);
  // Depois de aberta, a forma só é escondida: assim um texto ou gravação em andamento não se perde.
  const [usadas, setUsadas] = useState<string[]>([]);

  return (
    <section className="card mb-6 px-5 py-4">
      <h2 className="text-[15px] font-extrabold">Complete do seu jeito</h2>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {FORMAS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-expanded={aberta === f.id}
            onClick={() => {
              setAberta(aberta === f.id ? null : f.id);
              setUsadas((u) => (u.includes(f.id) ? u : [...u, f.id]));
            }}
            className={`btn btn-md ${aberta === f.id ? "btn-primary" : "btn-secondary"}`}
          >
            <f.icone size={15} /> {f.rotulo}
          </button>
        ))}
      </div>
      {FORMAS.filter((f) => usadas.includes(f.id)).map(({ id, dica, Corpo }) => (
        <div key={id} hidden={aberta !== id} className="mt-3 border-t border-border pt-3">
          <p className="mb-3 text-[12px] text-ink-soft">{dica}</p>
          <Corpo />
        </div>
      ))}
    </section>
  );
}

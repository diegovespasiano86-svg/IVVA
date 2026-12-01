"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import { proximoPar, raiz, type Escolha, type Informacao, type Par } from "@/lib/duplicados";

export type Decisao = {
  /** Chaves das informações que saem. */
  retirados: Set<string>;
  /** Pares marcados como diferentes. */
  diferentes: string[];
};

type Passo = { indice: number; retirados: Set<string>; diferentes: string[] };

const INICIO: Passo = { indice: 0, retirados: new Set(), diferentes: [] };

function decidir(pares: Par[], passo: Passo, escolha: Escolha): Passo {
  const par = pares[passo.indice];
  const retirados = new Set(passo.retirados);
  if (escolha !== "ambos") retirados.add(escolha === "a" ? par.b.chave : par.a.chave);
  return {
    retirados,
    diferentes: escolha === "ambos" ? [...passo.diferentes, par.id] : passo.diferentes,
    indice: proximoPar(pares, passo.indice + 1, retirados),
  };
}

/** Marca o que só existe neste texto, para a diferença saltar aos olhos. */
function Destacado({ texto, outro }: { texto: string; outro: string }) {
  const doOutro = new Set(outro.split(/[^\p{L}\p{N}]+/u).map(raiz));
  return (
    <p className="whitespace-pre-wrap text-[13px] leading-relaxed">
      {texto.split(/([\p{L}\p{N}]+(?:[.,]\d+)*)/u).map((pedaco, i) =>
        i % 2 === 1 && pedaco.split(/[.,]/).some((p) => !doOutro.has(raiz(p))) ? (
          <mark key={i} className="rounded-[3px] bg-amber/30 px-0.5 text-inherit">
            {pedaco}
          </mark>
        ) : (
          pedaco
        ),
      )}
    </p>
  );
}

function Lado({ info, outro, sugerido, aoEscolher }: { info: Informacao; outro: string; sugerido: boolean; aoEscolher: () => void }) {
  return (
    <div className={`flex flex-col gap-2.5 rounded-[12px] border px-3.5 py-3 ${sugerido ? "border-teal bg-teal/5" : "border-border bg-bg"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">{info.rotulo}</span>
        {sugerido && <span className="text-[11.5px] font-extrabold text-teal">Sugestão da Ivva</span>}
      </div>
      <div className="flex-1">
        <Destacado texto={info.texto} outro={outro} />
      </div>
      <button type="button" onClick={aoEscolher} className={`btn btn-sm ${sugerido ? "btn-primary" : "btn-secondary"}`}>
        <Check size={14} /> Ficar com este
      </button>
    </div>
  );
}

/** Um par por vez. Nada é gravado até o dono confirmar no final. */
export default function PopupDuplicados({
  pares,
  confirmar,
  aoConfirmar,
  aoFechar,
  salvando,
}: {
  pares: Par[];
  /** Texto do botão final. */
  confirmar: string;
  aoConfirmar: (d: Decisao) => void;
  aoFechar: () => void;
  salvando?: boolean;
}) {
  const [historico, setHistorico] = useState<Passo[]>([INICIO]);
  const passo = historico[historico.length - 1];
  const par = pares[passo.indice];
  const avancar = (p: Passo) => setHistorico((h) => [...h, p]);

  const claros = pares.slice(passo.indice).filter((p) => p.seguro && !passo.retirados.has(p.a.chave) && !passo.retirados.has(p.b.chave)).length;

  // Os pares claros vêm primeiro: aplica a sugestão enquanto forem claros.
  function aplicarClaros() {
    let atual = passo;
    while (atual.indice < pares.length && pares[atual.indice].seguro) atual = decidir(pares, atual, pares[atual.indice].sugerido);
    avancar(atual);
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 px-3 py-4" role="dialog" aria-modal="true" aria-labelledby="duplicados-titulo">
      <div className="card flex max-h-full w-full max-w-[760px] flex-col gap-4 overflow-y-auto px-5 py-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="duplicados-titulo" className="text-[17px] font-extrabold">
              {par ? "Encontrei informações parecidas" : "Pronto, revisei tudo"}
            </h2>
            <p className="text-[12.5px] text-ink-soft">
              {par ? `${passo.indice + 1} de ${pares.length} · Escolha qual vale. O que está marcado em amarelo é diferente entre os dois.` : "Confira o resumo e confirme."}
            </p>
          </div>
          <button type="button" onClick={aoFechar} disabled={salvando} aria-label="Fechar sem mudar nada" className="btn btn-ghost btn-sm !px-2">
            <X size={17} />
          </button>
        </div>

        {par ? (
          <>
            <p className={`text-[12.5px] font-extrabold ${par.precoDiferente ? "text-coral" : "text-purple"}`}>
              {par.precoDiferente ? "Atenção: os preços são diferentes." : par.igual ? "Os dois textos são iguais." : "Parece a mesma informação, escrita de formas diferentes."}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Lado info={par.a} outro={par.b.texto} sugerido={par.sugerido === "a"} aoEscolher={() => avancar(decidir(pares, passo, "a"))} />
              <Lado info={par.b} outro={par.a.texto} sugerido={par.sugerido === "b"} aoEscolher={() => avancar(decidir(pares, passo, "b"))} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {par.a.grupo !== "preco" && (
                <button type="button" onClick={() => avancar(decidir(pares, passo, "ambos"))} className="btn btn-secondary btn-sm">
                  São diferentes: manter os dois
                </button>
              )}
              {claros > 1 && (
                <button type="button" onClick={aplicarClaros} className="btn btn-secondary btn-sm">
                  Usar a sugestão nas {claros} repetições claras
                </button>
              )}
              {historico.length > 1 && (
                <button type="button" onClick={() => setHistorico((h) => h.slice(0, -1))} className="btn btn-ghost btn-sm">
                  Voltar
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="text-[13px]">
              {passo.retirados.size} {passo.retirados.size === 1 ? "versão repetida fica de fora" : "versões repetidas ficam de fora"}
              {passo.diferentes.length > 0 && ` · em ${passo.diferentes.length} ${passo.diferentes.length === 1 ? "caso você manteve os dois" : "casos você manteve os dois"}`}.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => aoConfirmar(passo)} disabled={salvando} className={`btn btn-primary btn-md ${salvando ? "btn-loading" : ""}`}>
                {salvando ? "Salvando…" : confirmar}
              </button>
              <button type="button" onClick={() => setHistorico((h) => h.slice(0, -1))} disabled={salvando} className="btn btn-ghost btn-md">
                Voltar
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

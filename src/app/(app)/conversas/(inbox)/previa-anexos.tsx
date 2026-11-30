"use client";

import { useCallback, useRef, useState } from "react";
import { FileText, Plus, SendHorizontal, X } from "lucide-react";
import { ACEITA_DOCUMENTO, ACEITA_MIDIA, tamanhoLegivel } from "@/lib/anexos";
import type { AnexoPronto } from "./preparar-anexo";

/** Prévia antes de enviar, como no WhatsApp: arquivo grande no meio, legenda e miniaturas embaixo. */
export default function PreviaAnexos({
  anexos,
  subindo,
  erro,
  onRemover,
  onFechar,
  onMais,
  onEnviar,
}: {
  anexos: AnexoPronto[];
  subindo: string | null;
  erro: string | null;
  onRemover: (a: AnexoPronto) => void;
  onFechar: () => void;
  onMais: (arquivos: File[]) => void;
  /** legendas na mesma ordem dos arquivos */
  onEnviar: (legendas: string[]) => void;
}) {
  const [sel, setSel] = useState<AnexoPronto>(anexos[0]);
  const [legendas, setLegendas] = useState(() => new Map<AnexoPronto, string>());
  const mais = useRef<HTMLInputElement>(null);
  const atual = anexos.includes(sel) ? sel : anexos[0];
  // liga o arquivo local ao elemento e libera a memória quando ele sai da tela
  const mostrar = useCallback(
    (el: HTMLImageElement | HTMLVideoElement | null) => {
      if (!el) return;
      const url = URL.createObjectURL(atual.blob);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [atual],
  );

  const enviar = () => {
    if (!subindo) onEnviar(anexos.map((a) => legendas.get(a) ?? ""));
  };

  return (
    <div role="dialog" aria-label="Enviar arquivos" className="wa-topo absolute inset-0 z-40 flex flex-col" onKeyDown={(e) => e.key === "Escape" && !subindo && onFechar()}>
      <div className="flex items-center gap-3 px-3 py-2">
        <button type="button" className="wa-icone" aria-label="Cancelar envio" onClick={onFechar} disabled={Boolean(subindo)}>
          <X size={22} />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-[15px]">{atual.nome}</p>
        <span className="w-10" />
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6">
        {atual.tipo === "foto" ? (
          // eslint-disable-next-line @next/next/no-img-element -- prévia local
          <img ref={mostrar} alt={atual.nome} className="max-h-full max-w-full rounded-lg object-contain" />
        ) : atual.tipo === "video" ? (
          <video ref={mostrar} controls className="max-h-full max-w-full rounded-lg" />
        ) : (
          <>
            <FileText size={72} strokeWidth={1.2} className="text-[var(--wa-acao)]" />
            <p className="text-[14px] text-[var(--wa-fraco)]">{tamanhoLegivel(atual.blob.size)}</p>
          </>
        )}
      </div>

      {erro && <p role="alert" className="wa-pilula mx-4 mt-2 font-semibold !text-coral">{erro}</p>}

      <div className="px-4 pb-2 pt-3">
        <div className="wa-campo mx-auto flex max-w-[720px] items-center px-5 py-2.5">
          <input
            key={anexos.indexOf(atual) + atual.nome}
            autoFocus
            defaultValue={legendas.get(atual) ?? ""}
            maxLength={1024}
            placeholder="Adicione uma legenda"
            aria-label="Legenda"
            className="w-full border-0 bg-transparent text-[15px] outline-0"
            onChange={(e) => setLegendas((m) => new Map(m).set(atual, e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && enviar()}
          />
        </div>
      </div>

      <div className="flex items-center gap-3 border-t border-[var(--wa-linha)] px-4 py-3">
        <div className="flex flex-1 items-center justify-center gap-2 overflow-x-auto py-1.5">
          {anexos.map((a, i) => (
            <span key={i} className="relative shrink-0">
              <button type="button" onClick={() => setSel(a)} title={a.nome} aria-label={a.nome} className={`flex h-14 w-14 flex-col items-center justify-center rounded-lg border-2 text-[11px] uppercase ${a === atual ? "border-[var(--wa-acao)]" : "border-[var(--wa-linha)]"}`}>
                <FileText size={20} />
                {a.extensao}
              </button>
              {!subindo && (
                <button type="button" aria-label={`Tirar ${a.nome}`} onClick={() => onRemover(a)} className="absolute -right-1.5 -top-1.5 rounded-full bg-[var(--wa-texto)] p-0.5 text-[var(--wa-painel)]">
                  <X size={11} />
                </button>
              )}
            </span>
          ))}
          <input
            ref={mais}
            type="file"
            accept={`${ACEITA_MIDIA},${ACEITA_DOCUMENTO}`}
            multiple
            hidden
            onChange={(e) => {
              onMais(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <button type="button" aria-label="Adicionar mais arquivos" disabled={Boolean(subindo)} onClick={() => mais.current?.click()} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[var(--wa-linha)]">
            <Plus size={22} />
          </button>
        </div>
        {subindo && <span role="status" className="text-[13px] text-[var(--wa-fraco)]">{subindo}</span>}
        <button type="button" onClick={enviar} disabled={Boolean(subindo)} className="wa-icone wa-enviar !h-14 !w-14" aria-label="Enviar" title="Enviar">
          <SendHorizontal size={24} />
        </button>
      </div>
    </div>
  );
}

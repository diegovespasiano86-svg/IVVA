"use client";

import { ImageOff, ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { LIMITES } from "@/lib/midias";
import { apagarArquivo, enviarArquivos } from "@/lib/midias-envio";

export type FotoItem = { id: string; path: string; url: string };

const ACEITA = "image/jpeg,image/png,image/webp";

function useEnvio(tenantId: string, itemId: string, fotos: FotoItem[]) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  async function enviar(lista: File[]) {
    if (enviando || lista.length === 0) return;
    setEnviando(true);
    const vagas = LIMITES.item.foto - fotos.length;
    // o limite do negócio inteiro quem confere é o banco; a mensagem dele volta aqui
    setErros(await enviarArquivos(tenantId, itemId, "foto", lista, vagas, LIMITES.total.foto));
    setEnviando(false);
    router.refresh();
  }
  async function apagar(f: FotoItem) {
    if (!(await apagarArquivo(f))) setErros(["Não consegui apagar agora. Tente de novo."]);
    router.refresh();
  }
  return { enviando, erros, enviar, apagar };
}

/** Quadradinho da lista do catálogo: mostra a foto, ou "Foto não disponível" com um clique para enviar. */
export function MiniaturaProduto({ tenantId, itemId, nome, fotos, podeEnviar, aoAbrir }: { tenantId: string; itemId: string; nome: string; fotos: FotoItem[]; podeEnviar: boolean; aoAbrir: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const { enviando, erros, enviar } = useEnvio(tenantId, itemId, fotos);
  const caixa = "relative flex h-[72px] w-[72px] shrink-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-[12px] text-center";
  if (fotos.length > 0) {
    return (
      <button type="button" onClick={aoAbrir} disabled={!podeEnviar} title={podeEnviar ? "Ver e trocar as fotos" : nome} className={`${caixa} border border-border transition-transform hover:scale-105`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={fotos[0].url} alt={nome} loading="lazy" className="h-full w-full object-cover" />
        {fotos.length > 1 && <span className="absolute bottom-1 right-1 rounded-full bg-black/70 px-1.5 text-[10px] font-bold text-white">{fotos.length}</span>}
      </button>
    );
  }
  return (
    <div className="shrink-0">
      <button type="button" disabled={!podeEnviar || enviando} onClick={() => input.current?.click()} title={erros[0] ?? (podeEnviar ? "Clique para colocar a foto" : "Foto não disponível")} className={`${caixa} border-2 border-dashed bg-surface-soft px-1 text-[9.5px] font-semibold leading-tight enabled:hover:border-purple enabled:hover:text-purple ${erros.length ? "border-coral text-coral" : "border-border text-ink-faint"}`}>
        {podeEnviar ? <ImagePlus size={18} aria-hidden="true" /> : <ImageOff size={18} aria-hidden="true" />}
        {enviando ? "Enviando…" : erros.length ? "Não enviou" : "Foto não disponível"}
      </button>
      <input ref={input} type="file" hidden multiple accept={ACEITA} onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; void enviar(l); }} />
    </div>
  );
}

/** Fotos do item dentro da edição: enviar e apagar. */
export function FotosDoItem({ tenantId, itemId, fotos }: { tenantId: string; itemId: string; fotos: FotoItem[] }) {
  const input = useRef<HTMLInputElement>(null);
  const { enviando, erros, enviar, apagar } = useEnvio(tenantId, itemId, fotos);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  return (
    <div className="w-full">
      <p className="mb-1.5 text-[12.5px] font-bold">Fotos ({fotos.length} de {LIMITES.item.foto}) <span className="font-normal text-ink-soft">· o robô manda ao cliente</span></p>
      <div className="flex flex-wrap gap-2">
        {fotos.map((f) => (
          <div key={f.id} className="w-[96px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt="" className="h-[96px] w-[96px] rounded-[12px] border border-border object-cover" />
            <button type="button" onClick={() => (confirmar === f.id ? void apagar(f) : setConfirmar(f.id))} className={`mt-0.5 w-full text-[11px] font-semibold hover:text-coral ${confirmar === f.id ? "text-coral" : "text-ink-faint"}`}>
              {confirmar === f.id ? "Apagar mesmo?" : "Apagar"}
            </button>
          </div>
        ))}
        {fotos.length < LIMITES.item.foto && (
          <button type="button" disabled={enviando} onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void enviar(Array.from(e.dataTransfer.files)); }} className="flex h-[96px] w-[96px] flex-col items-center justify-center gap-1 rounded-[12px] border-2 border-dashed border-border text-[11.5px] font-semibold text-ink-soft hover:border-purple hover:text-purple">
            <ImagePlus size={20} aria-hidden="true" />
            {enviando ? "Enviando…" : "Foto"}
          </button>
        )}
      </div>
      <input ref={input} type="file" hidden multiple accept={ACEITA} onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; void enviar(l); }} />
      {erros.map((m) => <p key={m} role="alert" className="mt-1 text-[12px] font-semibold text-coral">{m}</p>)}
    </div>
  );
}

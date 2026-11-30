"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Image as ImageIcon, Plus, SendHorizontal, Smile, X } from "lucide-react";
import { ACEITA_DOCUMENTO, ACEITA_MIDIA } from "@/lib/anexos";
import Menu from "./menu";
import { EMOJIS } from "./emojis";

const CHAVE = (id: string) => `ivva-rascunho-${id}`;

/** Barra de digitação: emojis, Enter envia, Shift+Enter quebra a linha e o texto fica guardado por conversa. */
export default function Composer({
  conversationId,
  enviando,
  onEnviar,
  onArquivos,
}: {
  conversationId: string;
  enviando: boolean;
  /** devolve true quando a mensagem saiu (aí o campo é limpo) */
  onEnviar: (texto: string) => Promise<boolean>;
  onArquivos: (arquivos: File[], comoDocumento: boolean) => void;
}) {
  const [texto, setTexto] = useState("");
  const [emojis, setEmojis] = useState(false);
  const [grupo, setGrupo] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const midia = useRef<HTMLInputElement>(null);
  const documento = useRef<HTMLInputElement>(null);

  function escolheu(e: React.ChangeEvent<HTMLInputElement>, comoDocumento: boolean) {
    const lista = Array.from(e.target.files ?? []);
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (lista.length) onArquivos(lista, comoDocumento);
  }

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o navegador depois de montar
      setTexto(sessionStorage.getItem(CHAVE(conversationId)) ?? "");
    } catch {}
    if (window.matchMedia("(hover: hover)").matches) ref.current?.focus();
  }, [conversationId]);

  function guardar(v: string) {
    setTexto(v);
    try {
      if (v) sessionStorage.setItem(CHAVE(conversationId), v);
      else sessionStorage.removeItem(CHAVE(conversationId));
    } catch {}
  }

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 126)}px`;
  }, [texto]);

  async function enviar() {
    const v = texto.trim();
    if (!v || enviando) return;
    setEmojis(false);
    guardar("");
    if (!(await onEnviar(v))) guardar(v); // não saiu: devolve o texto para tentar de novo
    ref.current?.focus();
  }

  function inserir(e: string) {
    const el = ref.current;
    const ini = el?.selectionStart ?? texto.length;
    const fim = el?.selectionEnd ?? texto.length;
    guardar((texto.slice(0, ini) + e + texto.slice(fim)).slice(0, 4000));
    requestAnimationFrame(() => el?.setSelectionRange(ini + e.length, ini + e.length));
  }

  return (
    <div className="relative px-3 pb-3 pt-1">
      {emojis && (
        <div className="wa-campo mb-2 !rounded-2xl p-2">
          <div className="mb-1 flex gap-1 border-b border-[var(--wa-linha)] pb-1">
            {EMOJIS.map((g, i) => (
              <button key={g.nome} type="button" title={g.nome} aria-label={g.nome} aria-pressed={grupo === i} onClick={() => setGrupo(i)} className={`flex-1 rounded-lg py-1 text-[19px] ${grupo === i ? "bg-[var(--wa-ativa)]" : ""}`}>
                {g.icone}
              </button>
            ))}
          </div>
          <div className="grid max-h-[210px] grid-cols-[repeat(auto-fill,minmax(40px,1fr))] overflow-y-auto">
            {EMOJIS[grupo].lista.map((e) => (
              <button key={e} type="button" onClick={() => inserir(e)} className="rounded-lg py-1 text-[24px] leading-8 hover:bg-[var(--wa-hover)]">
                {e}
              </button>
            ))}
          </div>
        </div>
      )}
      <input ref={midia} type="file" accept={ACEITA_MIDIA} multiple hidden onChange={(e) => escolheu(e, false)} />
      <input ref={documento} type="file" accept={ACEITA_DOCUMENTO} multiple hidden onChange={(e) => escolheu(e, true)} />
      <div className="wa-campo flex items-end gap-1 p-1.5">
        <div className="wa-anexar">
          <Menu rotulo="Anexar" alinhar="inicio" botao={<Plus size={24} />}>
            <button type="button" onClick={() => documento.current?.click()}>
              <FileText size={18} className="text-[var(--wa-acao)]" /> Documento
            </button>
            <button type="button" onClick={() => midia.current?.click()}>
              <ImageIcon size={18} className="text-blue" /> Fotos e vídeos
            </button>
          </Menu>
        </div>
        <button type="button" className="wa-icone" aria-label={emojis ? "Fechar emojis" : "Emojis"} title="Emojis" aria-expanded={emojis} onClick={() => setEmojis((v) => !v)}>
          {emojis ? <X size={22} /> : <Smile size={23} />}
        </button>
        <div className="flex min-h-10 min-w-0 flex-1 items-center px-1">
          <textarea
            ref={ref}
            rows={1}
            value={texto}
            maxLength={4000}
            aria-label="Digite uma mensagem"
            placeholder="Digite uma mensagem"
            onChange={(e) => guardar(e.target.value)}
            onPaste={(e) => {
              // colar uma imagem (Ctrl+V) abre a prévia, como no WhatsApp
              const colados = Array.from(e.clipboardData.files);
              if (colados.length) {
                e.preventDefault();
                onArquivos(colados, false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEmojis(false);
              // No celular o Enter quebra a linha, como no aplicativo.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(hover: hover)").matches) {
                e.preventDefault();
                void enviar();
              }
            }}
          />
        </div>
        <button type="button" onClick={() => void enviar()} disabled={!texto.trim() || enviando} className="wa-icone wa-enviar" aria-label="Enviar" title="Enviar">
          <SendHorizontal size={20} />
        </button>
      </div>
    </div>
  );
}

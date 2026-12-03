"use client";

import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import CopiarBotao from "@/components/copiar-botao";
import { AVISO_IA } from "@/lib/aviso-ia";
import { salvarPost } from "../posts/actions";
import { escreverArtigo } from "./actions";

const ESTILOS = {
  Balão: "border-radius:999px;padding:14px 20px",
  Barra: "left:0;right:0;bottom:0;text-align:center;border-radius:0;padding:14px",
  Cartão: "border-radius:14px;padding:16px 22px;box-shadow:0 12px 28px rgba(0,0,0,.25)",
  Discreto: "border-radius:8px;padding:8px 12px;font-size:13px",
  "Letra grande": "border-radius:16px;padding:18px 26px;font-size:22px",
} as const;

export function BotaoDoSite({ url, saudacao }: { url: string; saudacao: string }) {
  const [estilo, setEstilo] = useState<keyof typeof ESTILOS>("Balão");
  const base = estilo === "Barra" ? "position:fixed;" : "position:fixed;right:20px;bottom:20px;";
  const codigo = `<a href="${url}" target="_blank" rel="noopener" style="${base}z-index:9999;background:#6d5be0;color:#fff;font-family:sans-serif;font-weight:700;text-decoration:none;${ESTILOS[estilo]}">💬 Fale com a gente</a>`;
  const amostra: React.CSSProperties = {
    borderRadius: estilo === "Balão" ? 999 : estilo === "Barra" ? 0 : estilo === "Cartão" ? 14 : estilo === "Discreto" ? 8 : 16,
    padding: estilo === "Discreto" ? "6px 12px" : estilo === "Letra grande" ? "16px 24px" : "12px 20px",
    fontSize: estilo === "Letra grande" ? 20 : estilo === "Discreto" ? 12.5 : 14,
    width: estilo === "Barra" ? "100%" : undefined,
  };
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(ESTILOS) as (keyof typeof ESTILOS)[]).map((e) => (
          <button key={e} type="button" aria-pressed={estilo === e} className={`btn btn-sm ${estilo === e ? "btn-primary" : "btn-secondary"}`} onClick={() => setEstilo(e)}>{e}</button>
        ))}
      </div>
      <div className="mt-3 flex h-[130px] flex-col justify-end rounded-xl border border-dashed border-border bg-surface-soft p-2">
        <p className="mb-auto text-[11.5px] text-ink-faint">www.seusite.com.br · {saudacao}</p>
        <span className="self-end bg-[#6d5be0] text-center font-bold text-white" style={amostra}>💬 Fale com a gente</span>
      </div>
      <pre className="mt-3 overflow-x-auto rounded-lg bg-ink-deep p-3 text-[11px] leading-snug text-white">{codigo}</pre>
      <div className="mt-2 flex gap-2">
        <CopiarBotao texto={codigo} rotulo="Copiar a linha de código" className="btn btn-primary btn-sm" />
        <CopiarBotao texto={url} rotulo="Copiar só o link (para a bio)" />
      </div>
    </div>
  );
}

export function Artigo({ hoje }: { hoje: string }) {
  const [assunto, setAssunto] = useState("");
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <div>
      <input className="input w-full" aria-label="Dúvida que o artigo responde" placeholder="Que dúvida o seu cliente pesquisa? Ex.: como escolher…" maxLength={300} value={assunto} onChange={(e) => setAssunto(e.target.value)} />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={`btn btn-primary btn-sm ${ocupado ? "btn-loading" : ""}`}
          disabled={ocupado || !assunto.trim()}
          onClick={() =>
            iniciar(async () => {
              setAviso(null);
              const r = await escreverArtigo(assunto);
              if (r.texto) setTexto(r.texto);
              else setAviso({ ok: false, texto: r.erro ?? "" });
            })
          }
        >
          <Sparkles size={13} /> Escrever rascunho com a Ivva
        </button>
        <span className="text-[12px] text-ink-soft">{AVISO_IA}</span>
      </div>
      {texto && (
        <>
          <textarea className="input mt-3 min-h-[220px] w-full" aria-label="Rascunho do artigo" value={texto} maxLength={3000} onChange={(e) => setTexto(e.target.value)} />
          <p className="mt-1 text-[12px] text-ink-faint">Revise antes de publicar: confira preços e informações.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <CopiarBotao texto={texto} rotulo="Copiar artigo" />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={ocupado}
              onClick={() =>
                iniciar(async () => {
                  const r = await salvarPost({ data: hoje, rede: "outro", titulo: `Artigo: ${assunto}`.slice(0, 160), texto, situacao: "ideia" });
                  setAviso(r.erro ? { ok: false, texto: r.erro } : { ok: true, texto: "Guardado no Calendário de posts, no dia de hoje." });
                })
              }
            >
              Guardar no calendário
            </button>
          </div>
        </>
      )}
      {aviso && <p role="status" className={`mt-2 text-[12.5px] font-semibold ${aviso.ok ? "text-teal" : "text-coral"}`}>{aviso.texto}</p>}
    </div>
  );
}

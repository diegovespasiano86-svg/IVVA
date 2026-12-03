"use client";

import { useState, useTransition } from "react";
import { Plus, Sparkles, X } from "lucide-react";
import CopiarBotao from "@/components/copiar-botao";
import Portal from "@/components/portal";
import { AVISO_IA } from "@/lib/aviso-ia";
import { apagarPost, escreverPost, salvarPost, type Post } from "./actions";

const REDES: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", status: "Status do WhatsApp", outro: "Outro" };
const SITUACOES: Record<string, string> = { ideia: "Ideia", pronto: "Pronto", publicado: "Publicado" };
const COR: Record<string, string> = { ideia: "bg-[#fdf0dc] text-[#7a4a00]", pronto: "bg-purple/15 text-purple", publicado: "bg-teal/15 text-teal" };

export default function Quadro({ mes, posts, datas, hoje }: { mes: string; posts: Post[]; datas: Record<string, string>; hoje: string }) {
  const [edit, setEdit] = useState<Post | null>(null);
  const [aviso, setAviso] = useState("");
  const [ocupado, iniciar] = useTransition();
  const [ano, m] = mes.split("-").map(Number);
  const total = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  const vazios = (new Date(Date.UTC(ano, m - 1, 1)).getUTCDay() + 6) % 7;
  const novo = (data: string) => { setAviso(""); setEdit({ data, rede: "instagram", titulo: datas[data] ?? "", texto: "", situacao: "ideia" }); };

  return (
    <>
      <div className="mb-3 flex justify-end">
        <button type="button" className="btn btn-primary btn-md" onClick={() => novo(hoje.startsWith(mes) ? hoje : `${mes}-01`)}><Plus size={15} /> Novo post</button>
      </div>
      <div className="card overflow-x-auto px-3 py-3">
        <div className="grid min-w-[720px] grid-cols-7 gap-1.5">
          {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => <b key={d} className="px-1 text-[11.5px] uppercase text-ink-faint">{d}</b>)}
          {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} />)}
          {Array.from({ length: total }, (_, i) => {
            const data = `${mes}-${String(i + 1).padStart(2, "0")}`;
            return (
              <div key={data} className={`min-h-[96px] rounded-lg border p-1.5 ${data === hoje ? "border-purple" : "border-border"}`}>
                <button type="button" className="flex h-6 w-full items-center justify-between rounded text-[12px] font-bold hover:bg-surface-soft" onClick={() => novo(data)} aria-label={`Novo post no dia ${i + 1}`}>
                  <span className="px-1">{i + 1}</span><Plus size={12} className="text-ink-faint" />
                </button>
                {datas[data] && <p className="mb-1 rounded bg-coral/10 px-1 py-0.5 text-[10.5px] font-semibold leading-tight text-coral">{datas[data]}</p>}
                {posts.filter((p) => p.data === data).map((p) => (
                  <button key={p.id} type="button" className="mb-1 block w-full rounded-md bg-surface-soft p-1 text-left text-[11px] leading-tight hover:bg-purple/10" onClick={() => { setAviso(""); setEdit(p); }}>
                    <b>{REDES[p.rede]}</b>
                    <span className="line-clamp-2 block">{p.titulo}</span>
                    <span className={`mt-0.5 inline-block rounded px-1 text-[10px] font-bold ${COR[p.situacao]}`}>{SITUACOES[p.situacao]}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {edit && (
        <Portal>
          <div className="fixed inset-0 z-[70] flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label="Post">
            <button type="button" aria-label="Fechar" className="absolute inset-0 bg-ink-deep/60" onClick={() => setEdit(null)} />
            <div className="relative max-h-[90dvh] w-full max-w-[480px] overflow-y-auto rounded-2xl bg-surface p-5 text-ink">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-extrabold">{edit.id ? "Editar post" : "Novo post"}</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)} aria-label="Fechar"><X size={15} /></button>
              </div>
              <div className="flex flex-col gap-2.5">
                <input className="input" aria-label="Assunto" placeholder="Assunto do post" maxLength={160} value={edit.titulo} onChange={(e) => setEdit({ ...edit, titulo: e.target.value })} />
                <div className="grid grid-cols-3 gap-2">
                  <input type="date" className="input" aria-label="Data" value={edit.data} onChange={(e) => setEdit({ ...edit, data: e.target.value })} />
                  <select className="select" aria-label="Rede" value={edit.rede} onChange={(e) => setEdit({ ...edit, rede: e.target.value })}>{Object.entries(REDES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <select className="select" aria-label="Situação" value={edit.situacao} onChange={(e) => setEdit({ ...edit, situacao: e.target.value })}>{Object.entries(SITUACOES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </div>
                <textarea className="input min-h-[130px]" aria-label="Legenda" placeholder="Legenda" maxLength={3000} value={edit.texto ?? ""} onChange={(e) => setEdit({ ...edit, texto: e.target.value })} />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className={`btn btn-primary btn-sm ${ocupado ? "btn-loading" : ""}`}
                    disabled={ocupado || !edit.titulo.trim()}
                    onClick={() =>
                      iniciar(async () => {
                        setAviso("");
                        const r = await escreverPost(edit.titulo, REDES[edit.rede]);
                        if (r.texto) setEdit((p) => (p ? { ...p, texto: r.texto! } : p));
                        else setAviso(r.erro ?? "");
                      })
                    }
                  >
                    <Sparkles size={13} /> Escrever com a Ivva
                  </button>
                  {edit.texto && <CopiarBotao texto={edit.texto} rotulo="Copiar legenda" />}
                </div>
                <p className="text-[12px] text-ink-faint">{AVISO_IA} Você revisa, copia e publica na sua rede.</p>
                {aviso && <p role="alert" className="text-[12.5px] font-semibold text-coral">{aviso}</p>}
                <div className="mt-1 flex justify-between gap-2">
                  {edit.id ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => iniciar(async () => { await apagarPost(edit.id!); setEdit(null); })}>Apagar</button> : <span />}
                  <button
                    type="button"
                    className="btn btn-primary btn-md"
                    disabled={ocupado || !edit.titulo.trim()}
                    onClick={() =>
                      iniciar(async () => {
                        const r = await salvarPost(edit);
                        if (r.erro) return setAviso(r.erro);
                        setEdit(null);
                      })
                    }
                  >
                    Salvar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Sparkles, Upload } from "lucide-react";
import BaixarCsv from "@/components/baixar-csv";
import { AVISO_IA } from "@/lib/aviso-ia";
import { lerLancamentos, MODELO_LANCAMENTOS, type Lancamento } from "@/lib/financeiro";
import { desfazerLote, importarLancamentos, organizarComIA } from "./actions";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function TrazerLancamentos() {
  const [previa, setPrevia] = useState<Lancamento[] | null>(null);
  const [aviso, setAviso] = useState("");
  const [lote, setLote] = useState<string | null>(null);
  const [abrirIA, setAbrirIA] = useState(false);
  const [notas, setNotas] = useState("");
  const [ocupado, iniciar] = useTransition();

  function conferir(texto: string) {
    const r = lerLancamentos(texto);
    setLote(null);
    if (!r.itens.length) return setAviso("Não achei linhas com data e valor. Use a planilha modelo.");
    setPrevia(r.itens);
    setAviso(r.recusadas ? `${r.recusadas} linha(s) sem data ou valor ficaram de fora.` : "");
  }

  return (
    <section id="importar" className="card mb-4 scroll-mt-20 px-5 py-4">
      <h2 className="text-[15px] font-extrabold">Já registra vendas ou contas em outro lugar? Traga para cá</h2>
      <p className="mt-0.5 text-[12.5px] text-ink-soft">O fluxo de caixa só fica certo se as entradas e as saídas estiverem aqui. Não lance de novo o que já passou pelo Checkout.</p>
      <div className="mt-3 grid gap-2.5 md:grid-cols-3">
        <div className="rounded-xl border border-border px-4 py-3">
          <p className="text-[13.5px] font-bold">📄 Subir planilha</p>
          <p className="mb-2 mt-0.5 text-[12px] leading-snug text-ink-soft">Baixe o modelo padrão, preencha e envie em CSV. No Excel: Salvar como → CSV.</p>
          <div className="flex flex-wrap gap-2">
            <BaixarCsv nome="modelo-financeiro-ivva.csv" conteudo={MODELO_LANCAMENTOS} rotulo="Planilha modelo" />
            <label className="btn btn-primary btn-sm cursor-pointer">
              <Upload size={13} /> Enviar planilha
              <input
                type="file"
                accept=".csv,.txt,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.size > 2 * 1024 * 1024) return setAviso("Arquivo muito grande (máximo 2 MB).");
                  if (/\.xlsx?$/i.test(f.name)) return setAviso("Salve a planilha como CSV e envie de novo.");
                  f.text().then(conferir);
                }}
              />
            </label>
          </div>
        </div>
        <div className="rounded-xl border border-border px-4 py-3">
          <p className="text-[13.5px] font-bold">✨ A Ivva monta para mim</p>
          <p className="mb-2 mt-0.5 text-[12px] leading-snug text-ink-soft">Cole anotações ou o texto copiado de outro sistema. A Ivva organiza no padrão para você conferir.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAbrirIA((v) => !v)}>
            <Sparkles size={13} /> Organizar com a Ivva
          </button>
          <p className="mt-1.5 text-[11.5px] leading-snug text-ink-faint">{AVISO_IA}</p>
        </div>
        <div className="rounded-xl border border-border px-4 py-3">
          <p className="text-[13.5px] font-bold">🔌 Conectar por API <span className="ml-1 rounded-full bg-[#fdf0dc] px-2 py-0.5 text-[10.5px] font-bold text-[#7a4a00]">em breve</span></p>
          <p className="mt-0.5 text-[12px] leading-snug text-ink-soft">Seu sistema de vendas enviando os dados sozinho. Enquanto não libera, use a planilha.</p>
          <Link href="/relatorios/importar" className="mt-1 inline-block text-[12px] font-bold text-purple">Importar vendas de meses anteriores, por cliente →</Link>
        </div>
      </div>

      {abrirIA && (
        <div className="mt-3">
          <textarea className="input min-h-[110px] w-full" aria-label="Anotações para organizar" value={notas} maxLength={6000} onChange={(e) => setNotas(e.target.value)} placeholder={"01/12 venda Maria 98,70 pix\n05/12 pagar aluguel 1200"} />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!notas.trim() || ocupado}
              className={`btn btn-primary btn-sm ${ocupado ? "btn-loading" : ""}`}
              onClick={() =>
                iniciar(async () => {
                  setAviso("");
                  const r = await organizarComIA(notas);
                  if (r.texto) conferir(r.texto.replace(/```[a-z]*/gi, ""));
                  else setAviso(r.erro ?? "");
                })
              }
            >
              <Sparkles size={13} /> Organizar
            </button>
            <p className="text-[12px] text-ink-soft">{AVISO_IA}</p>
          </div>
        </div>
      )}

      {aviso && <p role="alert" className="mt-3 text-[12.5px] font-semibold text-coral">{aviso}</p>}

      {previa && (
        <div className="mt-3 rounded-xl border border-purple/40 px-4 py-3">
          <p className="text-[13.5px] font-bold">
            Confira antes de importar: {previa.length} linhas · entradas {brl(previa.filter((i) => i.tipo === "receber").reduce((s, i) => s + i.valor, 0))} · saídas {brl(previa.filter((i) => i.tipo === "pagar").reduce((s, i) => s + i.valor, 0))}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[12.5px]">
              <thead className="text-ink-faint">
                <tr><th className="py-1 pr-3">Tipo</th><th className="pr-3">Data</th><th className="pr-3">Descrição</th><th className="pr-3">Valor</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {previa.slice(0, 8).map((i, k) => (
                  <tr key={k} className="border-t border-border">
                    <td className="py-1 pr-3">{i.tipo === "pagar" ? "Saída" : "Entrada"}</td>
                    <td className="pr-3">{i.data.split("-").reverse().join("/")}</td>
                    <td className="pr-3">{i.descricao}</td>
                    <td className="pr-3 tabular-nums">{brl(i.valor)}</td>
                    <td>{i.pago ? "Pago" : "Pendente"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {previa.length > 8 && <p className="mt-1 text-[12px] text-ink-faint">…e mais {previa.length - 8}.</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPrevia(null)}>Cancelar</button>
            <button
              type="button"
              disabled={ocupado}
              className={`btn btn-primary btn-sm ${ocupado ? "btn-loading" : ""}`}
              onClick={() =>
                iniciar(async () => {
                  const r = await importarLancamentos(previa);
                  if (r.erro) return setAviso(r.erro);
                  setPrevia(null);
                  setNotas("");
                  setAviso("");
                  setLote(r.lote ?? null);
                })
              }
            >
              Importar
            </button>
          </div>
        </div>
      )}
      {lote && (
        <p role="status" className="mt-3 text-[12.5px] font-semibold text-teal">
          Lançamentos importados. Veja em Fluxo de caixa.{" "}
          <button
            type="button"
            className="font-bold text-purple underline"
            onClick={() =>
              iniciar(async () => {
                const r = await desfazerLote(lote);
                setAviso(r.erro ?? "");
                if (!r.erro) setLote(null);
              })
            }
          >
            Desfazer esta importação
          </button>
        </p>
      )}
    </section>
  );
}

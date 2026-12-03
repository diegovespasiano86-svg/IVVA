"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { lerCsv } from "@/lib/clientes";
import { lerNumero } from "@/lib/catalogo-importacao";
import { lerDataVenda } from "@/lib/vendas-importacao";
import { marcarConta } from "./actions";

export type Registro = { id: string | null; descricao: string; valor: number; data: string; sinal: 1 | -1 };
type Linha = { data: string; descricao: string; valor: number };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const NUMERO = /^-?\s*(R\$)?\s*-?\d[\d.]*,\d{2}$|^-?\d+\.\d{2}$/;

function lerExtrato(texto: string): Linha[] {
  if (/<STMTTRN>/i.test(texto)) {
    const campo = (b: string, c: string) => b.match(new RegExp(`<${c}>([^<\\r\\n]*)`, "i"))?.[1]?.trim() ?? "";
    return texto
      .split(/<STMTTRN>/i)
      .slice(1)
      .map((b) => {
        const d = campo(b, "DTPOSTED");
        return { data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, descricao: campo(b, "MEMO") || campo(b, "NAME"), valor: Number(campo(b, "TRNAMT").replace(",", ".")) };
      })
      .filter((l) => l.valor);
  }
  return lerCsv(texto)
    .map((l) => {
      const data = l.map((c) => lerDataVenda(c)).find(Boolean) ?? "";
      const iValor = l.findIndex((c) => NUMERO.test(c.trim()));
      const valor = iValor < 0 ? 0 : (lerNumero(l[iValor].replace(/-/g, "")) ?? 0) * (l[iValor].includes("-") ? -1 : 1);
      return { data, descricao: l.filter((c, i) => i !== iValor && !lerDataVenda(c)).join(" ").slice(0, 80), valor };
    })
    .filter((l) => l.data && l.valor);
}

export default function Conciliacao({ registros }: { registros: Registro[] }) {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [aviso, setAviso] = useState("");

  const usados = new Set<number>();
  const casadas = (linhas ?? []).slice(0, 200).map((l) => {
    const i = registros.findIndex(
      (r, k) => !usados.has(k) && Math.abs(r.valor - Math.abs(l.valor)) < 0.01 && r.sinal === (l.valor < 0 ? -1 : 1) && Math.abs(new Date(r.data).getTime() - new Date(l.data).getTime()) <= 3 * 86400000,
    );
    if (i >= 0) usados.add(i);
    return { ...l, par: i >= 0 ? registros[i] : null };
  });

  return (
    <div>
      <p className="mb-3 text-[13px] text-ink-soft">Envie o extrato do banco (OFX ou CSV). A ivva compara por valor e data (até 3 dias de diferença). O arquivo é lido no seu aparelho e não fica guardado.</p>
      <label className="btn btn-primary btn-sm cursor-pointer">
        <Upload size={13} /> Enviar extrato
        <input
          type="file"
          accept=".ofx,.csv,.txt"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 2 * 1024 * 1024) return setAviso("Arquivo muito grande (máximo 2 MB).");
            f.text().then((t) => {
              const l = lerExtrato(t);
              setAviso(l.length ? "" : "Não consegui ler lançamentos nesse arquivo. Prefira o formato OFX do banco.");
              setLinhas(l.length ? l : null);
            });
          }}
        />
      </label>
      {aviso && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-coral">{aviso}</p>}
      {linhas && (
        <>
          <p className="mt-3 text-[13px] font-bold">{casadas.filter((c) => c.par).length} de {casadas.length} lançamentos combinam com o que está na ivva.</p>
          <ul className="mt-2 flex flex-col gap-2">
            {casadas.map((c, k) => (
              <li key={k} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border px-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">{c.data.split("-").reverse().join("/")} · {c.descricao || "Lançamento"} · <span className={c.valor < 0 ? "text-coral" : "text-teal"}>{brl(c.valor)}</span></p>
                  <p className="text-[12px] text-ink-soft">{c.par ? `Combina com: ${c.par.descricao}` : "Sem registro na ivva: confira se falta lançar."}</p>
                </div>
                {c.par?.id ? (
                  <form action={marcarConta}>
                    <input type="hidden" name="id" value={c.par.id} />
                    <button className="btn btn-primary btn-sm">Confirmar baixa</button>
                  </form>
                ) : (
                  <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${c.par ? "bg-[#e3f6f1] text-[#0f6b55]" : "bg-[#fdf0dc] text-[#7a4a00]"}`}>{c.par ? "Conferido" : "Conferir"}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

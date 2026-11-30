"use client";

import { useEffect, useState } from "react";
import { EVENTOS_FUNIL } from "@/lib/funil-eventos";

export type Estagio = { key: string; label: string };
export type VendaModo = "ok" | "auto" | "nao";

const OPCAO = "flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5 text-[13px] font-semibold has-[:checked]:border-purple has-[:checked]:bg-purple/5";
const VENDAS: [VendaModo, string, string][] = [
  ["ok", "Sim, e eu confirmo a venda (recomendado)", "O cartão só vira venda com o seu OK."],
  ["auto", "Sim, e ele marca a venda sozinho", "Atenção: dizer que pagou não prova o pagamento."],
  ["nao", "Não vende", "Informa, tira dúvidas e passa o cliente para você."],
];

export function regrasIniciais(estagios: Estagio[], salvas?: Record<string, string> | null) {
  return Object.fromEntries(
    EVENTOS_FUNIL.map((e) => {
      const i = e.padrao === -1 ? estagios.length - 1 : e.padrao < 0 ? -1 : Math.min(e.padrao, estagios.length - 1);
      return [e.id, salvas ? (salvas[e.id] ?? "") : (estagios[i]?.key ?? "")];
    }),
  ) as Record<string, string>;
}

/** Passos do exemplo animado; no último, quem vende e quem confirma muda o destino. */
const PASSEIO = ["primeira", "preco", "proposta", "comprou"] as const;

export default function Funil(p: {
  estagios: Estagio[];
  ativo: boolean;
  setAtivo: (v: boolean) => void;
  venda: VendaModo;
  setVenda: (v: VendaModo) => void;
  regras: Record<string, string>;
  setRegras: (r: Record<string, string>) => void;
}) {
  const [passo, setPasso] = useState(-1);
  const [confirmou, setConfirmou] = useState(false);
  useEffect(() => {
    if (passo < 0 || passo >= PASSEIO.length - 1) return;
    const t = setTimeout(() => setPasso(passo + 1), 1700);
    return () => clearTimeout(t);
  }, [passo]);

  const confirmado = p.venda === "ok" && confirmou && passo >= 3;
  let coluna = 0;
  PASSEIO.slice(0, passo + 1).forEach((id) => {
    const alvo = id === "comprou" && p.venda === "auto" ? p.regras.venda : p.regras[id];
    const i = p.estagios.findIndex((e) => e.key === alvo);
    if (i > coluna) coluna = i;
  });
  const colunaVenda = p.estagios.findIndex((e) => e.key === p.regras.venda);
  if (confirmado && colunaVenda >= 0) coluna = colunaVenda;
  const evento = passo >= 0 ? EVENTOS_FUNIL.find((e) => e.id === PASSEIO[passo]) : null;

  return (
    <section className="card px-5 py-4">
      <p className="text-[15px] font-bold">3. Venda e funil</p>
      <p className="mb-3 text-[12.5px] text-ink-faint">O funil é o quadro do CRM: cada cliente é um cartão que anda pelas colunas.</p>
      <label className={`${OPCAO} mb-3`}>
        <input type="checkbox" name="funil_ativo" checked={p.ativo} onChange={(e) => p.setAtivo(e.target.checked)} className="mt-1 accent-[var(--purple)]" />
        <span>
          Quero definir como o robô vende e move os cartões
          <span className="block text-[11.5px] font-normal text-ink-faint">
            Desmarcado: a primeira mensagem leva à 2ª coluna e um horário marcado leva à última.
          </span>
        </span>
      </label>
      <div className={p.ativo ? "grid gap-4 lg:grid-cols-2" : "hidden"}>
        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-bold">O robô pode vender?</p>
          {VENDAS.map(([v, titulo, dica]) => (
            <label key={v} className={OPCAO}>
              <input type="radio" name="venda_modo" value={v} checked={p.venda === v} onChange={() => p.setVenda(v)} className="mt-1 accent-[var(--purple)]" />
              <span>
                {titulo}
                <span className="block text-[11.5px] font-normal text-ink-faint">{dica}</span>
              </span>
            </label>
          ))}
          <p className="mt-2 text-[13px] font-bold">Como o cartão anda</p>
          {EVENTOS_FUNIL.map((e) => (
            <label key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[12.5px]">
              <span>
                {e.titulo}
                <span className="block text-[11px] text-ink-faint">{e.como}</span>
              </span>
              <select name={`funil_${e.id}`} value={p.regras[e.id] ?? ""} onChange={(ev) => p.setRegras({ ...p.regras, [e.id]: ev.target.value })} className="select !w-auto">
                <option value="">Não mover</option>
                {p.estagios.map((c) => (
                  <option key={c.key} value={c.key}>→ {c.label}</option>
                ))}
              </select>
            </label>
          ))}
          <p className="text-[11.5px] text-ink-faint">
            Para criar ou renomear colunas, abra o <a href="/crm" className="font-semibold text-purple">CRM</a>.
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-2.5">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {p.estagios.map((c, i) => (
              <div key={c.key} className="min-h-[110px] min-w-[80px] flex-1 basis-0 rounded-[10px] border border-dashed border-border p-1.5">
                <p className="text-[11px] font-bold">{c.label}</p>
                {i === coluna && (
                  <div className="mt-1.5 rounded-[8px] border border-purple bg-purple/10 p-1.5 text-[11px]">
                    <b>Maria Souza</b>
                    <br />99999-0000
                    {passo >= 3 && p.venda === "ok" && !confirmou && (
                      <button type="button" onClick={() => setConfirmou(true)} className="mt-1 block font-bold text-coral underline">Confirmar venda?</button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-secondary btn-sm self-start" onClick={() => {
              setConfirmou(false);
              setPasso(0);
            }}>▶ Ver o cartão andando</button>
          <p role="status" className="min-h-[20px] text-[12.5px]">
            {evento && (
              <>
                {confirmado ? "Você confirmou a venda" : evento.titulo} → <b>{p.estagios[coluna]?.label}</b>
                {passo >= 3 && p.venda === "ok" && !confirmou && ". Toque em Confirmar venda no cartão para ele ir à coluna de venda."}
                {passo >= 3 && p.venda === "nao" && ". O robô chama você para fechar a venda."}
              </>
            )}
          </p>
          <div className="rounded-[10px] border border-teal/40 bg-teal/10 px-3.5 py-2.5 text-[12.5px]">
            💬 <b>Como ver e atualizar:</b> abra <b>CRM</b> no menu. Durante o atendimento o robô move o cartão sozinho e anota o motivo. Você pode arrastar o cartão quando quiser.
          </div>
        </div>
      </div>
    </section>
  );
}

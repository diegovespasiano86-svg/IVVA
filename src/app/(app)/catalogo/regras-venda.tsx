"use client";

import { useState, useTransition } from "react";
import { salvarRegrasItem, type OpcaoGrupo, type RegrasItem } from "./actions";

export type ConfigVendaItem = Partial<Omit<RegrasItem, "pausa">> & { pausado_ate?: string | null };

const CAMPO = "w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]";
const MARCA = "flex cursor-pointer items-start gap-2 rounded-[10px] border border-border px-3 py-2 text-[12.5px] font-semibold has-[:checked]:border-purple has-[:checked]:bg-purple/5";

/** Regras de venda de um item do Catálogo: o que muda no atendimento do robô só para este produto ou serviço. */
export default function RegrasVenda({ itemId, tipo, inicial, aoFechar }: { itemId: string; tipo: "servico" | "venda"; inicial: ConfigVendaItem | null; aoFechar: () => void }) {
  const [opcoes, setOpcoes] = useState<OpcaoGrupo[]>(inicial?.opcoes ?? []);
  const [qtdMax, setQtdMax] = useState(inicial?.qtd_max ? String(inicial.qtd_max) : "");
  const [aprov, setAprov] = useState(Boolean(inicial?.exige_aprovacao));
  const [retirada, setRetirada] = useState(Boolean(inicial?.so_retirada));
  const [enc, setEnc] = useState(Boolean(inicial?.sob_encomenda));
  const [sinalTipo, setSinalTipo] = useState<"valor" | "pct">(inicial?.sinal?.tipo ?? "valor");
  const [sinalValor, setSinalValor] = useState(inicial?.sinal?.valor ? String(inicial.sinal.valor) : "");
  const [orient, setOrient] = useState(inicial?.orientacoes ?? "");
  const pausado = Boolean(inicial?.pausado_ate && Date.parse(inicial.pausado_ate) > new Date().valueOf());
  const [pausa, setPausa] = useState<RegrasItem["pausa"]>("manter");
  const [msg, setMsg] = useState("");
  const [pendente, iniciar] = useTransition();
  const ehVenda = tipo === "venda";

  const mudarGrupo = (i: number, p: Partial<OpcaoGrupo>) => setOpcoes((a) => a.map((g, j) => (j === i ? { ...g, ...p } : g)));

  function salvar() {
    setMsg("");
    iniciar(async () => {
      const r = await salvarRegrasItem(itemId, {
        opcoes,
        qtd_max: qtdMax ? Number(qtdMax) : null,
        exige_aprovacao: aprov,
        so_retirada: retirada,
        sob_encomenda: enc,
        sinal: sinalValor ? { tipo: sinalTipo, valor: Number(sinalValor.replace(",", ".")) } : null,
        orientacoes: orient,
        pausa,
      });
      if (r.erro) setMsg(r.erro);
      else aoFechar();
    });
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border bg-surface-soft px-4 py-3">
      <p className="text-[13px] font-bold">Regras de venda deste {ehVenda ? "produto" : "serviço"}</p>
      <p className="-mt-2 text-[12px] text-ink-faint">Valem só para este item. O que não for marcado segue as regras gerais em Meu robô → Vendas e pedidos.</p>

      {ehVenda && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {pausado || pausa === "amanha" ? (
              <>
                <span className="rounded-full bg-coral/10 px-2.5 py-0.5 text-[11.5px] font-bold text-coral">{pausa === "volta" ? "Vai voltar a vender" : "Pausado hoje"}</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPausa("volta")}>Voltar a vender</button>
              </>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPausa("amanha")}>Acabou hoje: pausar até amanhã</button>
            )}
            <span className="text-[11.5px] text-ink-faint">Pausar não mexe no estoque: o robô só para de vender.</span>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-[12.5px] font-bold">Opções do cliente (tamanho, sabor, adicionais)</p>
            {opcoes.map((g, i) => (
              <div key={i} className="flex flex-col gap-1.5 rounded-[10px] border border-border bg-surface p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input value={g.nome} placeholder="Nome (ex.: Tamanho)" onChange={(e) => mudarGrupo(i, { nome: e.target.value })} className={`${CAMPO} !w-[200px]`} aria-label="Nome do grupo de opções" />
                  <label className="flex items-center gap-1.5 text-[12px] font-semibold">
                    <input type="checkbox" checked={g.obrigatorio} onChange={(e) => mudarGrupo(i, { obrigatorio: e.target.checked })} className="accent-[var(--purple)]" /> Cliente precisa escolher
                  </label>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpcoes((a) => a.filter((_, j) => j !== i))}>Remover grupo</button>
                </div>
                {g.escolhas.map((e, k) => (
                  <div key={k} className="grid grid-cols-[1fr_110px_auto] items-center gap-2">
                    <input value={e.nome} placeholder="Escolha (ex.: 500 ml)" onChange={(ev) => mudarGrupo(i, { escolhas: g.escolhas.map((x, y) => (y === k ? { ...x, nome: ev.target.value } : x)) })} className={CAMPO} aria-label="Nome da escolha" />
                    <input type="number" min={0} step={0.5} value={e.preco} onChange={(ev) => mudarGrupo(i, { escolhas: g.escolhas.map((x, y) => (y === k ? { ...x, preco: Number(ev.target.value) || 0 } : x)) })} className={CAMPO} aria-label="Valor a mais em reais" title="Valor a mais (R$)" />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => mudarGrupo(i, { escolhas: g.escolhas.filter((_, y) => y !== k) })} aria-label="Remover escolha">✕</button>
                  </div>
                ))}
                <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => mudarGrupo(i, { escolhas: [...g.escolhas, { nome: "", preco: 0 }] })}>+ Escolha</button>
              </div>
            ))}
            <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => setOpcoes((a) => [...a, { nome: "", obrigatorio: false, escolhas: [{ nome: "", preco: 0 }] }])}>+ Grupo de opções</button>
            <p className="text-[11.5px] text-ink-faint">Cada escolha pode somar um valor ao preço do item (ex.: 500 ml +R$ 8). Quem cobra é o sistema, nunca a IA.</p>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <label className={MARCA}><input type="checkbox" checked={aprov} onChange={(e) => setAprov(e.target.checked)} className="mt-0.5 accent-[var(--purple)]" /><span>Sempre exigir aprovação da equipe</span></label>
            <label className={MARCA}><input type="checkbox" checked={retirada} onChange={(e) => setRetirada(e.target.checked)} className="mt-0.5 accent-[var(--purple)]" /><span>Só retirada (não entrega)</span></label>
            <label className={MARCA}><input type="checkbox" checked={enc} onChange={(e) => setEnc(e.target.checked)} className="mt-0.5 accent-[var(--purple)]" /><span>Sob encomenda (cliente escolhe data)</span></label>
          </div>
          <label className="w-[220px] text-[12.5px] font-semibold">
            Quantidade máxima por pedido
            <input type="number" min={0} value={qtdMax} onChange={(e) => setQtdMax(e.target.value)} placeholder="Sem limite" className={`${CAMPO} mt-1`} />
          </label>
        </>
      )}

      {!ehVenda && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[12.5px] font-semibold">
            Sinal para confirmar o horário
            <div className="mt-1 flex gap-1.5">
              <select value={sinalTipo} onChange={(e) => setSinalTipo(e.target.value as "valor" | "pct")} className={`${CAMPO} !w-[110px]`}>
                <option value="valor">R$</option>
                <option value="pct">% do valor</option>
              </select>
              <input value={sinalValor} onChange={(e) => setSinalValor(e.target.value)} placeholder="Sem sinal" className={`${CAMPO} !w-[120px]`} inputMode="decimal" />
            </div>
            <span className="block text-[11.5px] font-normal text-ink-faint">Pede o Pix do sinal antes de confirmar. Exige plano Completo e Asaas ou chave Pix.</span>
          </label>
        </div>
      )}

      <label className="text-[12.5px] font-semibold">
        {ehVenda ? "Aviso ao cliente sobre este produto (opcional)" : "Orientação ao confirmar este serviço (opcional)"}
        <textarea rows={2} value={orient} onChange={(e) => setOrient(e.target.value)} placeholder={ehVenda ? "Ex.: Contém glúten." : "Ex.: Venha em jejum de 8 horas."} className={`${CAMPO} mt-1`} />
      </label>

      <div className="flex items-center gap-3">
        <button type="button" disabled={pendente} onClick={salvar} className="btn btn-primary btn-sm">{pendente ? "Salvando…" : "Salvar regras"}</button>
        <button type="button" onClick={aoFechar} className="btn btn-secondary btn-sm">Cancelar</button>
        {msg && <span role="alert" className="text-[12.5px] font-semibold text-coral">{msg}</span>}
      </div>
    </div>
  );
}

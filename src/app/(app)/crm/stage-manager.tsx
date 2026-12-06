"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { salvarFases } from "./actions";

type Estagio = { id: string; key: string; label: string };
type Linha = { uid: string; id: string | null; label: string };

function linhasDe(estagios: Estagio[]): Linha[] {
  return estagios.map((e) => ({ uid: e.id, id: e.id, label: e.label }));
}

export default function StageManager({ estagios }: { estagios: Estagio[] }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [linhas, setLinhas] = useState<Linha[]>(() => linhasDe(estagios));
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [novo, setNovo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  function abrir() {
    setLinhas(linhasDe(estagios));
    setExcluidos([]);
    setNovo("");
    setErro("");
    setAberto(true);
  }

  function mover(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= linhas.length) return;
    const copia = [...linhas];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    setLinhas(copia);
  }

  function renomear(i: number, label: string) {
    setLinhas(linhas.map((l, k) => (k === i ? { ...l, label } : l)));
  }

  function remover(i: number) {
    const l = linhas[i];
    if (
      !confirm(
        `Excluir "${l.label}"? Os clientes nessa fase vão para a primeira fase da lista. Vale ao salvar.`,
      )
    )
      return;
    if (l.id) setExcluidos([...excluidos, l.id]);
    setLinhas(linhas.filter((_, k) => k !== i));
  }

  function adicionar() {
    const nome = novo.trim();
    if (!nome) return;
    setLinhas([...linhas, { uid: `n-${Date.now()}`, id: null, label: nome }]);
    setNovo("");
  }

  async function salvar() {
    setErro("");
    setSalvando(true);
    // inclui o que ficou digitado em "Nome da nova fase" sem apertar + Fase
    const pendenteNovo = novo.trim();
    const itens = [
      ...linhas,
      ...(pendenteNovo ? [{ uid: "x", id: null, label: pendenteNovo }] : []),
    ].map((l) => ({ id: l.id, label: l.label }));
    const r = await salvarFases(itens, excluidos);
    setSalvando(false);
    if (r?.erro) {
      setErro(r.erro);
      return;
    }
    setAberto(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        title="Editar o funil: renomear, reordenar, criar ou excluir fases"
        aria-label="Editar as fases do funil"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-soft transition-colors hover:border-purple/50 hover:bg-purple/10 hover:text-purple"
      >
        <Pencil size={15} aria-hidden="true" />
      </button>

      {aberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 px-4"
          onClick={() => !salvando && setAberto(false)}
        >
          <div
            className="card flex max-h-[90vh] w-full max-w-[440px] flex-col px-5 py-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-[16.5px] font-extrabold">
                Fases do funil
              </h2>
              <button
                onClick={() => setAberto(false)}
                className="text-[13px] text-ink-faint"
              >
                Fechar ✕
              </button>
            </div>

            <p className="mb-3 text-[12.5px] text-ink-soft">
              Renomeie, reordene ou crie fases e depois toque em{" "}
              <b>Salvar</b>, uma vez só, no fim. Os clientes acompanham a fase
              pelo nome, então renomear não perde o histórico.
            </p>

            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              <ul className="flex flex-col gap-2">
                {linhas.map((l, i) => (
                  <li
                    key={l.uid}
                    className="flex items-center gap-2 rounded-[10px] border border-border px-2.5 py-2"
                  >
                    <div className="flex flex-col">
                      <button
                        title="Mover para cima"
                        disabled={i === 0 || salvando}
                        onClick={() => mover(i, -1)}
                        className="text-[11px] text-ink-faint hover:text-ink disabled:opacity-30"
                      >
                        ▲
                      </button>
                      <button
                        title="Mover para baixo"
                        disabled={i === linhas.length - 1 || salvando}
                        onClick={() => mover(i, 1)}
                        className="text-[11px] text-ink-faint hover:text-ink disabled:opacity-30"
                      >
                        ▼
                      </button>
                    </div>

                    <input
                      value={l.label}
                      onChange={(e) => renomear(i, e.target.value)}
                      className="input flex-1"
                    />

                    <button
                      disabled={linhas.length <= 1 || salvando}
                      onClick={() => remover(i)}
                      className="text-[11.5px] font-bold text-coral disabled:opacity-30"
                    >
                      Excluir
                    </button>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex gap-2">
                <input
                  value={novo}
                  onChange={(e) => setNovo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      adicionar();
                    }
                  }}
                  placeholder="Nome da nova fase"
                  className="input flex-1"
                />
                <button
                  type="button"
                  onClick={adicionar}
                  disabled={salvando || !novo.trim()}
                  className="btn border border-border bg-surface px-3.5 py-2 text-[12.5px] disabled:opacity-60"
                >
                  + Fase
                </button>
              </div>
            </div>

            {erro && <p className="mt-3 text-[12.5px] text-coral">{erro}</p>}

            <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
              <button
                onClick={() => setAberto(false)}
                disabled={salvando}
                className="btn border border-border bg-surface px-3.5 py-2 text-[12.5px]"
              >
                Cancelar
              </button>
              <button
                onClick={salvar}
                disabled={salvando}
                className="btn bg-ink px-4 py-2 text-[12.5px] text-white disabled:opacity-60"
              >
                {salvando ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

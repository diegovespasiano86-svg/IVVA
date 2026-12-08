"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { marcarVarios } from "./segmentacao-actions";
import type { Etiqueta, Lista } from "@/lib/marcadores";

type Contexto = { marcados: Set<string>; trocar: (ids: string[], marcar: boolean) => void };
const Selecionados = createContext<Contexto>({ marcados: new Set(), trocar: () => {} });

export function CaixaCliente({ id, nome }: { id: string; nome: string }) {
  const { marcados, trocar } = useContext(Selecionados);
  return <input type="checkbox" className="h-4 w-4 cursor-pointer" aria-label={`Selecionar ${nome}`} checked={marcados.has(id)} onChange={(e) => trocar([id], e.target.checked)} />;
}

export function CaixaTodos({ ids }: { ids: string[] }) {
  const { marcados, trocar } = useContext(Selecionados);
  return (
    <input type="checkbox" className="h-4 w-4 cursor-pointer" aria-label="Selecionar todos desta página" title="Selecionar todos desta página" checked={ids.length > 0 && ids.every((i) => marcados.has(i))} onChange={(e) => trocar(ids, e.target.checked)} />
  );
}

/** Guarda quem foi marcado na tabela e mostra a barra para pôr ou tirar etiqueta e lista de todos de uma vez. */
export function Selecao({ etiquetas, listas, idsDoFiltro, children }: { etiquetas: Etiqueta[]; listas: Lista[]; idsDoFiltro: string[]; children: React.ReactNode }) {
  const [marcados, setMarcados] = useState(new Set<string>());
  const [alvo, setAlvo] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);
  const [salvando, iniciar] = useTransition();

  function trocar(ids: string[], marcar: boolean) {
    setAviso(null);
    setMarcados((atual) => {
      const novo = new Set(atual);
      for (const i of ids) {
        if (marcar) novo.add(i);
        else novo.delete(i);
      }
      return novo;
    });
  }

  function aplicar(ativo: boolean) {
    const [tipo, id] = alvo.split(":") as ["etiqueta" | "lista", string];
    const nome = (tipo === "etiqueta" ? etiquetas : listas).find((x) => x.id === id)?.nome;
    iniciar(async () => {
      const r = await marcarVarios([...marcados], tipo, id, ativo);
      if (r.erro) return setAviso({ texto: r.erro, erro: true });
      const n = r.total ?? 0;
      const quem = `${n} ${n === 1 ? "cliente" : "clientes"}`;
      setAviso({ texto: ativo ? `"${nome}" colocada em ${quem}.` : `"${nome}" tirada de ${quem}.`, erro: false });
      setMarcados(new Set());
    });
  }

  const semDestino = etiquetas.length === 0 && listas.length === 0;
  const todosDoFiltro = idsDoFiltro.slice(0, 1000);

  return (
    <Selecionados.Provider value={{ marcados, trocar }}>
      {marcados.size === 0 ? (
        <p className={`mb-3 text-[12.5px] font-semibold ${aviso?.erro ? "text-coral" : aviso ? "text-teal" : "text-ink-soft"}`} role="status">
          {aviso?.texto ?? "Marque as caixinhas ao lado dos nomes para colocar etiqueta ou lista em vários de uma vez."}
        </p>
      ) : (
        <div className="card sticky top-2 z-30 mb-3 flex flex-wrap items-center gap-2 px-4 py-3">
          <strong className="text-[13px]">
            {marcados.size} {marcados.size === 1 ? "selecionado" : "selecionados"}
          </strong>
          {semDestino ? (
            <span className="text-[12.5px] text-ink-soft">Crie uma etiqueta ou uma lista nas abas acima.</span>
          ) : (
            <>
              <select value={alvo} onChange={(e) => setAlvo(e.target.value)} aria-label="Etiqueta ou lista" className="select !h-9 !w-auto min-w-[190px]">
                <option value="">Escolha etiqueta ou lista…</option>
                {etiquetas.length > 0 && (
                  <optgroup label="Etiquetas">
                    {etiquetas.map((e) => (
                      <option key={e.id} value={`etiqueta:${e.id}`}>{e.nome}</option>
                    ))}
                  </optgroup>
                )}
                {listas.length > 0 && (
                  <optgroup label="Listas">
                    {listas.map((l) => (
                      <option key={l.id} value={`lista:${l.id}`}>{l.nome}</option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button type="button" disabled={!alvo || salvando} className="btn btn-primary btn-sm" onClick={() => aplicar(true)}>Colocar</button>
              <button type="button" disabled={!alvo || salvando} className="btn btn-secondary btn-sm" onClick={() => aplicar(false)}>Tirar</button>
            </>
          )}
          {marcados.size < todosDoFiltro.length && (
            <button type="button" className="text-[12.5px] font-bold text-purple hover:underline" onClick={() => trocar(todosDoFiltro, true)}>
              Selecionar todos os {todosDoFiltro.length}
            </button>
          )}
          <button type="button" className="text-[12.5px] font-semibold text-ink-soft hover:text-ink" onClick={() => setMarcados(new Set())}>Limpar</button>
          {aviso?.erro && <span className="text-[12.5px] font-semibold text-coral">{aviso.texto}</span>}
        </div>
      )}
      {children}
    </Selecionados.Provider>
  );
}

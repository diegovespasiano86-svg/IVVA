"use client";

import { useState, useTransition } from "react";
import { Check, Pencil, RotateCcw, X } from "lucide-react";
import { renomearFunil } from "./actions";

/** Título do funil com ícones ao lado: lápis renomeia o funil; o ícone de voltar restaura o nome padrão. */
export default function FunilNome({ nome: nomeSalvo, padrao, editavel }: { nome: string | null; padrao: string; editavel: boolean }) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState<string | null>(nomeSalvo);
  const [valor, setValor] = useState(nomeSalvo ?? padrao);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const exibido = nome || padrao;

  function salvar(novo: string) {
    iniciar(async () => {
      const r = await renomearFunil(novo);
      if (r.ok) {
        const novoNome = novo.trim() || null;
        setNome(novoNome);
        setValor(novoNome ?? padrao);
        setEditando(false);
        setErro("");
      } else setErro(r.erro ?? "Não consegui salvar.");
    });
  }

  if (editando) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          salvar(valor.trim() === padrao ? "" : valor);
        }}
        className="inline-flex items-center gap-1.5"
      >
        <input autoFocus value={valor} onChange={(e) => setValor(e.target.value)} maxLength={60} aria-label="Nome do funil" className="titulo-funil w-[min(320px,60vw)] rounded-lg border border-border bg-surface px-2 py-0.5" />
        <button type="submit" disabled={pendente} title="Salvar nome" aria-label="Salvar nome" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-soft hover:text-purple">
          <Check size={15} />
        </button>
        <button type="button" onClick={() => { setEditando(false); setValor(exibido); setErro(""); }} title="Cancelar" aria-label="Cancelar" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-soft hover:text-coral">
          <X size={15} />
        </button>
        {erro && <span className="text-[12px] font-semibold text-coral">{erro}</span>}
      </form>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="titulo-funil">{exibido}</span>
      {editavel && (
        <>
          <button type="button" onClick={() => { setValor(exibido); setEditando(true); }} title="Renomear o funil" aria-label="Renomear o funil" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-soft transition-colors hover:border-purple/50 hover:bg-purple/10 hover:text-purple">
            <Pencil size={15} />
          </button>
          {nome && (
            <button type="button" disabled={pendente} onClick={() => salvar("")} title="Voltar ao nome padrão" aria-label="Voltar ao nome padrão" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-soft hover:text-ink">
              <RotateCcw size={14} />
            </button>
          )}
        </>
      )}
    </span>
  );
}

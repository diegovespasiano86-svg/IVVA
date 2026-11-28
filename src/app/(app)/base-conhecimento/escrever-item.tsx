"use client";

import { useRef, useState, useTransition } from "react";
import { criarBloco } from "./blocos-actions";
import { pedirOrganizacao, TEXTO_PARA_ORGANIZAR } from "./evento-organizar";

/** Uma informação por vez. Texto grande vai para a organização com a Ivva, sem cortar nada. */
export default function EscreverItem() {
  const [texto, setTexto] = useState("");
  const [salvando, iniciar] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const longo = texto.trim().length > TEXTO_PARA_ORGANIZAR;

  return (
    <form
      ref={form}
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (longo) {
          pedirOrganizacao({ texto });
          setTexto("");
          return;
        }
        const dados = new FormData(e.currentTarget);
        iniciar(async () => {
          await criarBloco(dados);
          setTexto("");
        });
      }}
    >
      <textarea
        name="conteudo"
        required
        rows={3}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Escreva aqui…"
        className="resize-none rounded-[10px] border border-border bg-surface px-3 py-2.5 text-[13px]"
      />
      {longo && <p className="text-[12px] font-semibold text-purple">Esse texto tem vários assuntos. A Ivva separa cada um no lugar certo.</p>}
      <button type="submit" disabled={salvando} className="btn btn-primary btn-md self-start">
        {longo ? "Organizar com a Ivva" : salvando ? "Salvando…" : "Adicionar"}
      </button>
    </form>
  );
}

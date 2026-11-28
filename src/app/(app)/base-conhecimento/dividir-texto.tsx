"use client";

import { Wand2 } from "lucide-react";
import { pedirOrganizacao } from "./evento-organizar";

/** Aviso para texto corrido: a Ivva separa por assunto, você revisa e só então o original é trocado. */
export default function DividirTexto({ id, conteudo }: { id: string; conteudo: string }) {
  const previa = conteudo.replace(/\s+/g, " ").trim().slice(0, 70);
  return (
    <section className="card mb-3 border-amber/40 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-extrabold">Você tem um texto corrido de {conteudo.length.toLocaleString("pt-BR")} caracteres</p>
          <p className="truncate text-[12.5px] font-semibold text-ink-soft">“{previa}…”</p>
          <p className="text-[12.5px] text-ink-soft">
            A Ivva separa regras, horários, produtos e o restante, cada um no lugar certo. O original só é apagado se você cadastrar tudo o que ela separar.
          </p>
        </div>
        <button type="button" onClick={() => pedirOrganizacao({ texto: conteudo, substituirId: id })} className="btn btn-primary btn-md">
          <Wand2 size={15} /> Organizar com a Ivva
        </button>
      </div>
    </section>
  );
}

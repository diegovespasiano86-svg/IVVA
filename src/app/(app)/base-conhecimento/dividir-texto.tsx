"use client";

import { useState, useTransition } from "react";
import { Wand2 } from "lucide-react";
import { pedirOrganizacao } from "./evento-organizar";
import { removerTextoCorrido } from "./organizar-actions";

/** Aviso para texto corrido: a Ivva separa por assunto, você revisa e o original sai da base. */
export default function DividirTexto({ id, conteudo }: { id: string; conteudo: string }) {
  const previa = conteudo.replace(/\s+/g, " ").trim().slice(0, 70);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [removendo, iniciar] = useTransition();

  return (
    <section className="card mb-3 border-amber/40 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-extrabold">Você tem um texto corrido de {conteudo.length.toLocaleString("pt-BR")} caracteres</p>
          <p className="truncate text-[12.5px] font-semibold text-ink-soft">“{previa}…”</p>
          <p className="text-[12.5px] text-ink-soft">
            A Ivva separa regras, horários, produtos e o restante, cada um no lugar certo. Depois que você cadastrar, o texto corrido sai daqui.
          </p>
        </div>
        <button type="button" onClick={() => pedirOrganizacao({ texto: conteudo, substituirId: id })} className="btn btn-primary btn-md">
          <Wand2 size={15} /> Organizar com a Ivva
        </button>
      </div>

      <details className="mt-2 text-[12.5px]">
        <summary className="cursor-pointer font-semibold text-ink-soft">Ver o texto ou remover (se você já organizou)</summary>
        <p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-[10px] border border-border bg-bg px-3 py-2">{conteudo}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {confirmando ? (
            <>
              <span className="font-semibold">Remover da base? Uma cópia fica em Arquivos enviados.</span>
              <button
                type="button"
                disabled={removendo}
                onClick={() =>
                  iniciar(async () => {
                    try {
                      setErro((await removerTextoCorrido(id)).erro);
                    } catch {
                      setErro("Não consegui remover agora. Tente de novo.");
                    }
                  })
                }
                className="btn btn-primary btn-sm"
              >
                {removendo ? "Removendo…" : "Sim, remover"}
              </button>
              <button type="button" disabled={removendo} onClick={() => setConfirmando(false)} className="btn btn-ghost btn-sm">
                Cancelar
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmando(true)} className="btn btn-secondary btn-sm">
              Já está organizado: remover texto
            </button>
          )}
        </div>
        {erro && <p role="alert" className="mt-2 font-semibold text-coral">{erro}</p>}
      </details>
    </section>
  );
}

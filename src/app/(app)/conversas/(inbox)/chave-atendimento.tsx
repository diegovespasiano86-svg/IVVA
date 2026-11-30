"use client";

import { useState, useTransition } from "react";
import { Bot, UserRound } from "lucide-react";
import { assumirConversa, restaurarBot } from "../actions";

/** Quem atende esta conversa: um clique passa para o robô ou assume de volta. */
export default function ChaveAtendimento({ id, status, soHumano }: { id: string; status: "bot" | "humano" | "encerrada"; soHumano: boolean }) {
  const [salvando, iniciar] = useTransition();
  const [confirmar, setConfirmar] = useState(false);

  function passar(acao: (f: FormData) => Promise<void>) {
    setConfirmar(false);
    iniciar(async () => {
      const f = new FormData();
      f.set("conversation_id", id);
      await acao(f);
    });
  }

  const botao = (ativo: boolean) =>
    `flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-bold transition-colors ${ativo ? "bg-[var(--wa-acao)] text-white" : "text-[var(--wa-fraco)] hover:text-[var(--wa-acao)]"}`;

  return (
    <div className="relative shrink-0">
      <div role="group" aria-label="Quem atende esta conversa" className={`flex items-center rounded-full border border-[var(--wa-linha)] p-0.5 ${salvando ? "opacity-60" : ""}`}>
        <button type="button" disabled={salvando} aria-pressed={status === "humano"} title="Você atende esta conversa" onClick={() => status === "bot" && passar(assumirConversa)} className={botao(status === "humano")}>
          <UserRound size={14} /> Você
        </button>
        <button
          type="button"
          disabled={salvando}
          aria-pressed={status === "bot"}
          title="Passar a conversa para o robô"
          onClick={() => {
            if (status !== "humano") return;
            if (soHumano) setConfirmar(true);
            else passar(restaurarBot);
          }}
          className={botao(status === "bot")}
        >
          <Bot size={14} /> Robô
        </button>
      </div>
      {confirmar && (
        <div role="alertdialog" aria-label="Confirmar passagem para o robô" className="card absolute right-0 top-full z-20 mt-2 w-[250px] p-3 text-[12.5px]">
          <p className="mb-2">Este cliente está marcado como <b>só seu</b>. Tirar a marca e passar para o robô?</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => passar(restaurarBot)}>Passar ao robô</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmar(false)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

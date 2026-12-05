"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import AtivarPush from "@/components/ativar-push";
import { concluirAvisos, salvarQuemRecebeAvisos } from "../actions";

const QUEM = [
  ["todos", "Toda a equipe", "Quem tem acesso ao sistema e ligou o aviso no aparelho."],
  ["dono", "Só o dono", "Só quem é administrador do negócio recebe."],
] as const;

/** Quem recebe o aviso no celular quando o robô chama uma pessoa ou chega pedido para aprovar. */
export default function AvisosBloco({ quemInicial, aparelhos, depois }: { quemInicial: "todos" | "dono"; aparelhos: number; depois: string | null }) {
  const router = useRouter();
  const [quem, setQuem] = useState(quemInicial);
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();

  function escolher(q: "todos" | "dono") {
    if (q === quem) return;
    const antes = quem;
    setQuem(q);
    setErro("");
    iniciar(async () => {
      const r = await salvarQuemRecebeAvisos(q);
      if (r.erro) {
        setQuem(antes);
        setErro(r.erro);
      }
    });
  }

  function concluir() {
    setErro("");
    iniciar(async () => {
      const r = await concluirAvisos();
      if (r.erro) return setErro(r.erro);
      if (depois) router.push(depois);
      else router.refresh();
    });
  }

  return (
    <div>
      <p className="ip-rot">Quem recebe o aviso</p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Quem recebe o aviso">
        {QUEM.map(([k, t, d]) => (
          <button key={k} type="button" role="radio" aria-checked={quem === k} className={`ip-opcao ${quem === k ? "on" : ""}`} onClick={() => escolher(k)}>
            <b>{t}</b>
            <small>{d}</small>
          </button>
        ))}
      </div>
      <p className="ip-rot">Avisos neste aparelho</p>
      <div className="flex flex-wrap items-center gap-2">
        <AtivarPush />
        <span className="text-[12.5px] text-ink-soft">
          {aparelhos > 0 ? `${aparelhos} ${aparelhos === 1 ? "aparelho já recebe" : "aparelhos já recebem"} aviso.` : "Nenhum aparelho recebe aviso ainda."}
        </span>
      </div>
      <details className="mt-3 text-[12.5px] text-ink-soft">
        <summary className="cursor-pointer font-bold text-ink">Como receber no celular, mesmo com o app fechado</summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
          <li>Abra o ivva no navegador do celular e entre com o seu login.</li>
          <li>
            iPhone: toque em <b>Compartilhar</b> e em <b>Adicionar à Tela de Início</b>. Android: no menu ⋮, <b>Instalar app</b>.
          </li>
          <li>Abra pelo ícone novo, volte a esta etapa e toque em “Avisar neste aparelho”.</li>
          <li>Cada pessoa da equipe faz o mesmo no próprio celular.</li>
        </ol>
      </details>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={salvando} onClick={concluir} className={`btn btn-primary btn-md ${salvando ? "btn-loading" : ""}`}>
          Pronto, continuar →
        </button>
        {erro && (
          <span role="alert" className="text-[12.5px] font-semibold text-coral">
            {erro}
          </span>
        )}
      </div>
    </div>
  );
}

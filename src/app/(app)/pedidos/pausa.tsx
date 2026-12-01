"use client";

import { useState, useTransition } from "react";
import { Pause, Play } from "lucide-react";
import { pausarPedidos } from "./actions";

/** Pausa rápida: o robô para de registrar pedidos por um tempo (cozinha lotada, intervalo). */
export default function PausaPedidos({ pausaAte, ligado }: { pausaAte: string | null; ligado: boolean }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const [minutos, setMinutos] = useState(30);
  if (!ligado) return null;
  const pausado = Boolean(pausaAte && Date.parse(pausaAte) > new Date().valueOf());
  const ate = pausaAte ? new Date(pausaAte).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : "";
  const rodar = (m: number) =>
    iniciar(async () => {
      setErro("");
      const r = await pausarPedidos(m);
      if (!r.ok) setErro(r.mensagem);
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {pausado ? (
        <>
          <span className="rounded-full bg-coral/10 px-2.5 py-1 text-[12px] font-bold text-coral">Pedidos pausados até {ate}</span>
          <button type="button" disabled={pendente} onClick={() => rodar(0)} className="btn btn-primary btn-sm"><Play size={14} /> Voltar a receber</button>
        </>
      ) : (
        <>
          <select value={minutos} onChange={(e) => setMinutos(Number(e.target.value))} aria-label="Quanto tempo pausar" className="select !w-auto">
            <option value={15}>15 min</option>
            <option value={30}>30 min</option>
            <option value={60}>1 hora</option>
            <option value={120}>2 horas</option>
            <option value={1440}>O dia todo</option>
          </select>
          <button type="button" disabled={pendente} onClick={() => rodar(minutos)} className="btn btn-secondary btn-sm"><Pause size={14} /> Pausar pedidos</button>
        </>
      )}
      {erro && <span role="alert" className="text-[12px] font-semibold text-coral">{erro}</span>}
    </div>
  );
}

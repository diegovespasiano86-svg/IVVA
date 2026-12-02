"use client";

import { useActionState } from "react";
import { salvarFoto, type EstadoFoto } from "@/app/(app)/relatorios/evolucao/actions";
import { CAMPOS, type Numeros } from "@/lib/evolucao";

const escrever = (v: number | undefined) => (v === undefined ? "" : String(v).replace(".", ","));

/** Formulário de números de uma foto (ponto de partida, mês ou revisão), já preenchido com o que se sabe. */
export default function FormFoto({ tipo, valores, botao, tenant, soFaturamento }: { tipo: "marco_zero" | "mensal" | "revisao"; valores?: Numeros; botao: string; tenant?: string; soFaturamento?: boolean }) {
  const [estado, acao, pendente] = useActionState<EstadoFoto, FormData>(salvarFoto, { erro: null });
  const campos = soFaturamento ? CAMPOS.filter((c) => c.mensal) : CAMPOS;

  return (
    <form action={acao}>
      <input type="hidden" name="tipo" value={tipo} />
      {tenant && <input type="hidden" name="tenant" value={tenant} />}
      <div className={`grid gap-3 ${soFaturamento ? "sm:max-w-[280px]" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
        {campos.map((c) => (
          <div key={c.id}>
            <label htmlFor={`${tipo}-${c.id}`} className="!mb-1">
              {c.rotulo}
              {c.formato === "brl" ? " (R$)" : ""}
            </label>
            <input id={`${tipo}-${c.id}`} name={c.id} inputMode="decimal" autoComplete="off" className="input" defaultValue={escrever(valores?.[c.id])} placeholder={c.dica ?? "Opcional"} />
          </div>
        ))}
      </div>
      {!soFaturamento && (
        <div className="mt-3">
          <label htmlFor={`${tipo}-obs`} className="!mb-1">
            O que mudou no negócio? (opcional)
          </label>
          <textarea id={`${tipo}-obs`} name="observacao" rows={2} maxLength={600} className="input" />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pendente} className="btn btn-primary btn-md disabled:opacity-60">
          {pendente ? "Salvando…" : botao}
        </button>
        {estado.erro && (
          <p role="alert" className="text-[12.5px] font-semibold text-coral">
            {estado.erro}
          </p>
        )}
        {estado.ok && (
          <p role="status" className="text-[12.5px] font-semibold text-teal">
            {estado.ok}
          </p>
        )}
      </div>
    </form>
  );
}

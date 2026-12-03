"use client";

import { useState } from "react";
import { lerBoleto } from "@/lib/financeiro";
import { criarConta } from "./actions";

export default function NovaConta({ tipo, hoje }: { tipo: "pagar" | "receber"; hoje: string }) {
  const [valor, setValor] = useState("");
  const [vencimento, setVencimento] = useState(hoje);
  const [descricao, setDescricao] = useState("");
  const [boleto, setBoleto] = useState("");
  const lido = lerBoleto(boleto);

  return (
    <div className="mb-3">
      <form
        action={async (f) => {
          await criarConta(f);
          setValor("");
          setDescricao("");
          setBoleto("");
        }}
        className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]"
      >
        <input type="hidden" name="tipo" value={tipo} />
        <input name="descricao" required maxLength={200} className="input" aria-label="Descrição" placeholder={tipo === "pagar" ? "Ex.: Aluguel, fornecedor" : "Ex.: Venda a prazo para Maria"} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        <input name="categoria" maxLength={60} className="input" aria-label="Categoria" placeholder="Categoria" />
        <input name="valor" required inputMode="decimal" className="input" aria-label="Valor" placeholder="Valor" value={valor} onChange={(e) => setValor(e.target.value)} />
        <input name="vencimento" type="date" required className="input" aria-label="Vencimento" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
        <button className="btn btn-primary btn-sm">Adicionar</button>
      </form>
      {tipo === "pagar" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            className="input min-w-0 flex-1"
            aria-label="Linha digitável do boleto"
            placeholder="Ler boleto: cole aqui a linha digitável (os 47 números)"
            value={boleto}
            onChange={(e) => {
              setBoleto(e.target.value);
              const r = lerBoleto(e.target.value);
              if (!r) return;
              if (r.valor) setValor(r.valor.toFixed(2).replace(".", ","));
              if (r.vencimento) setVencimento(r.vencimento);
              if (!descricao) setDescricao("Boleto");
            }}
          />
          <span className="text-[12px] text-ink-soft">{lido ? "Valor e vencimento preenchidos. Confira antes de adicionar." : boleto ? "Confira se colou os 47 números." : "Preenche valor e vencimento."}</span>
        </div>
      )}
    </div>
  );
}

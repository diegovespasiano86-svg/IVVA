"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { criarContato, type ResultadoContato } from "@/app/(app)/crm/actions";

/**
 * Formulário único de "Novo contato" (Funil e Caixa de atendimento).
 * Ao salvar, o botão mostra "Salvo" em destaque e o balão fecha sozinho.
 */
export default function NovoContato({
  classeBotao = "btn shrink-0 cursor-pointer whitespace-nowrap bg-ink px-4 py-2 text-[13px] text-white",
  rotulo = "+ Novo contato",
  aoSalvar,
}: {
  classeBotao?: string;
  rotulo?: React.ReactNode;
  aoSalvar?: (r: ResultadoContato) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [resultado, setResultado] = useState<ResultadoContato | null>(null);
  const [salvando, iniciar] = useTransition();
  const caixa = useRef<HTMLDivElement>(null);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const salvo = resultado?.ok === true;

  useEffect(() => () => { if (relogio.current) clearTimeout(relogio.current); }, []);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (salvando || salvo) return;
    const dados = new FormData(e.currentTarget);
    setResultado(null);
    iniciar(async () => {
      let r: ResultadoContato;
      try {
        r = await criarContato(dados);
      } catch {
        r = { ok: false, erro: "Sem conexão. Tente de novo." };
      }
      setResultado(r);
      if (!r.ok) return;
      // Dá tempo de ler a confirmação; número repetido fica um pouco mais.
      relogio.current = setTimeout(() => {
        setAberto(false);
        setResultado(null);
        aoSalvar?.(r);
      }, r.jaExistia ? 2600 : 1200);
    });
  }

  return (
    <div ref={caixa} className="relative">
      <button type="button" className={classeBotao} aria-expanded={aberto} aria-label="Novo contato" title="Novo contato" onClick={() => { setAberto((v) => !v); setResultado(null); }}>
        {rotulo}
      </button>
      {aberto && (
        <form onSubmit={salvar} className="card absolute right-0 top-11 z-30 flex w-[min(92vw,300px)] flex-col gap-2 p-4 text-left shadow-[0_24px_48px_-16px_rgba(20,18,27,0.35)]">
          <p className="text-[13px] font-extrabold">Novo contato</p>
          <input name="nome" placeholder="Nome do cliente" required autoFocus aria-label="Nome do cliente" className="input w-full" />
          <input name="telefone" placeholder="WhatsApp com DDD" required inputMode="tel" aria-label="WhatsApp" className="input w-full" />
          {resultado?.erro && <p role="alert" className="text-[12.5px] font-semibold text-coral">{resultado.erro}</p>}
          {resultado?.jaExistia && <p role="status" className="text-[12.5px] font-semibold text-ink-soft">Esse número já está cadastrado como {resultado.jaExistia}.</p>}
          <button type="submit" disabled={salvando} aria-live="polite" className={`btn btn-md justify-center ${salvo ? "bg-teal text-white" : "btn-primary"}`}>
            {salvo ? <><Check size={16} /> {resultado?.jaExistia ? "Já salvo" : "Salvo"}</> : salvando ? "Salvando…" : "Salvar contato"}
          </button>
        </form>
      )}
    </div>
  );
}

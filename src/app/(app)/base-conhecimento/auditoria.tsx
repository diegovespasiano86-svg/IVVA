"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { ShieldCheck } from "lucide-react";
import { paresDoCadastro } from "@/lib/duplicados";
import { resolverDuplicados } from "./auditoria-actions";
import { assinarDispensados, conjuntoDispensados, dispensar, lerDispensados } from "./dispensados";
import PopupDuplicados, { type Decisao } from "./popup-duplicados";

/** Vigia a base: avisa das repetições que já existem e abre o popup quando surge uma nova. */
export default function Auditoria({ base, regras }: { base: { id: string; texto: string }[]; regras: string[] }) {
  // Antes de ler o navegador não mostra nada, para não piscar pares já dispensados.
  const bruto = useSyncExternalStore(assinarDispensados, lerDispensados, () => null);
  const todos = useMemo(() => paresDoCadastro(base, regras), [base, regras]);
  const pares = useMemo(() => {
    if (bruto === null) return [];
    const fora = conjuntoDispensados(bruto);
    return todos.filter((p) => !fora.has(p.id));
  }, [todos, bruto]);

  // O que já existia quando a tela abriu não abre o popup sozinho.
  const [conhecidos, setConhecidos] = useState(() => new Set(todos.map((p) => p.id)));
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  const surgiu = pares.some((p) => !conhecidos.has(p.id));
  const mostrar = (aberto || surgiu) && pares.length > 0;

  function fechar() {
    setConhecidos(new Set(todos.map((p) => p.id)));
    setAberto(false);
  }

  function confirmar(d: Decisao) {
    setErro(null);
    iniciar(async () => {
      const chaves = [...d.retirados];
      try {
        const r = await resolverDuplicados({
          ids: chaves.filter((c) => c.startsWith("b:")).map((c) => c.slice(2)),
          regras: chaves.filter((c) => c.startsWith("r:")).map((c) => c.slice(2)),
        });
        if (r.erro) setErro(r.erro);
        else dispensar(d.diferentes);
      } catch {
        setErro("Não consegui salvar agora. Tente de novo.");
      }
      fechar();
    });
  }

  if (pares.length === 0) return null;

  return (
    <section className="card mb-5 border-amber/40 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[14px] font-extrabold">
            <ShieldCheck size={17} className="text-amber" /> Auditoria da Ivva: {pares.length} {pares.length === 1 ? "possível repetição" : "possíveis repetições"}
          </p>
          <p className="text-[12.5px] text-ink-soft">Informação repetida ou diferente confunde o atendimento. Veja lado a lado e escolha qual vale.</p>
        </div>
        <button type="button" onClick={() => setAberto(true)} className="btn btn-primary btn-md">
          Revisar agora
        </button>
      </div>
      {erro && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-coral">{erro}</p>}
      {mostrar && <PopupDuplicados key={pares.length} pares={pares} confirmar="Confirmar e limpar" aoConfirmar={confirmar} aoFechar={fechar} salvando={salvando} />}
    </section>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import NovoContato from "@/components/novo-contato";
import { formatarTelefone } from "@/lib/clientes";
import { abrirConversa, listarContatosCaixa, type ContatoCaixa } from "../actions";

const simples = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const POR_VEZ = 100;

/** Lista completa de contatos, como no WhatsApp: escolher um abre a conversa. */
export default function ListaContatos({ busca, aoAbrir }: { busca: string; aoAbrir: () => void }) {
  const router = useRouter();
  const [contatos, setContatos] = useState<ContatoCaixa[] | null>(null);
  const [limite, setLimite] = useState(POR_VEZ);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    listarContatosCaixa().then(setContatos).catch(() => setErro("Não consegui carregar os contatos. Tente de novo."));
  }, []);

  async function abrir(contactId: string) {
    if (abrindo) return;
    setAbrindo(contactId);
    setErro(null);
    const r = await abrirConversa(contactId).catch(() => ({ id: undefined, erro: "Sem conexão. Tente de novo." }));
    setAbrindo(null);
    if (!r.id) return setErro(r.erro ?? "Não consegui abrir a conversa.");
    router.push(`/conversas/${r.id}`);
    aoAbrir();
  }

  const digitos = busca.replace(/\D/g, "");
  const achados = (contatos ?? []).filter(
    (c) => !busca || simples(c.nome).includes(simples(busca)) || (digitos.length >= 3 && c.telefone.replace(/\D/g, "").includes(digitos)),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--wa-linha)] px-3 pb-2">
        <span className="text-[13px] text-[var(--wa-fraco)]">
          {contatos ? `${achados.length} ${achados.length === 1 ? "contato" : "contatos"}` : "Carregando…"}
        </span>
        <NovoContato
          classeBotao="btn btn-primary btn-sm whitespace-nowrap"
          rotulo={<><UserPlus size={15} /> Novo contato</>}
          aoSalvar={(r) => r.contactId && void abrir(r.contactId)}
        />
      </div>
      {erro && <p role="alert" className="px-4 py-2 text-[13px] font-semibold text-coral">{erro}</p>}
      <ul className="flex-1 overflow-y-auto">
        {contatos && achados.length === 0 && <li className="px-6 py-14 text-center text-[14px] text-[var(--wa-fraco)]">Nenhum contato encontrado.</li>}
        {achados.slice(0, limite).map((c) => (
          <li key={c.id} className="wa-item">
            <button type="button" onClick={() => void abrir(c.id)} disabled={abrindo === c.id} className="flex h-[66px] w-full items-center pl-3 text-left">
              <span className="wa-avatar mr-3 h-[44px] w-[44px] text-[15px]" aria-hidden="true">{c.nome.slice(0, 2).toUpperCase()}</span>
              <span className="flex h-full min-w-0 flex-1 flex-col justify-center border-b border-[var(--wa-linha)] pr-4">
                <span className="truncate text-[16px] leading-[21px]">{c.nome}</span>
                <span className="truncate text-[13.5px] text-[var(--wa-fraco)]">{abrindo === c.id ? "Abrindo…" : formatarTelefone(c.telefone)}</span>
              </span>
            </button>
          </li>
        ))}
        {achados.length > limite && (
          <li className="py-3 text-center">
            <button type="button" onClick={() => setLimite((l) => l + POR_VEZ)} className="text-[14px] font-semibold text-[var(--wa-acao)]">Mostrar mais</button>
          </li>
        )}
      </ul>
    </div>
  );
}

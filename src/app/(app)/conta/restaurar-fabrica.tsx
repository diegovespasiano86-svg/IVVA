"use client";

import { useState, useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { restaurarDeFabrica } from "./actions";

const OPCOES = [
  { id: "base", titulo: "Base de conhecimento", texto: "Todos os textos e arquivos que a Ivva aprendeu sobre o seu negócio." },
  { id: "robo", titulo: "Configuração do robô", texto: "Regras, tom, nome da atendente e automações voltam ao padrão. O robô continua ligado ou pausado como está." },
  { id: "catalogo", titulo: "Catálogo de produtos e serviços", texto: "Todos os itens, preços, estoque e movimentações." },
  { id: "midias", titulo: "Fotos e vídeos do robô", texto: "A lista de mídias que o robô envia." },
  { id: "relatorios", titulo: "Meus painéis (relatórios salvos)", texto: "Os relatórios que você salvou ou fixou no Início." },
  { id: "implantacao", titulo: "Implantação", texto: "O passo a passo recomeça do início." },
] as const;

/** Atalho para começar do zero: marca o que apagar, confirma duas vezes e só então apaga. Nunca mexe em clientes, conversas, vendas, assinatura, equipe nem no WhatsApp. */
export default function RestaurarFabrica() {
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [confirmar, setConfirmar] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState(false);
  const [pendente, iniciar] = useTransition();

  const alternar = (id: string) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const nomes = OPCOES.filter((o) => marcados.includes(o.id)).map((o) => o.titulo);

  function fechar() {
    setAberto(false);
    setConfirmar(false);
    setTexto("");
    setErro(null);
  }

  function apagar() {
    setErro(null);
    iniciar(async () => {
      const r = await restaurarDeFabrica(marcados, texto);
      if (r.ok) {
        setFeito(true);
        setMarcados([]);
        fechar();
      } else setErro(r.erro ?? "Não consegui restaurar agora.");
    });
  }

  return (
    <section className="rounded-2xl border-2 border-coral/50 bg-coral/5 px-5 py-5" aria-labelledby="rf-titulo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-extrabold uppercase tracking-wide text-coral">Recomeçar do zero</p>
          <h2 id="rf-titulo" className="mt-0.5 text-[18px] font-extrabold">Restaurar de fábrica</h2>
          <p className="mt-1 max-w-[640px] text-[13px] text-ink-soft">
            Escolha o que apagar do que já foi preenchido e comece de novo. Seus clientes, conversas, vendas, equipe, assinatura e a conexão do WhatsApp <b>não são tocados</b>.
          </p>
        </div>
        <button type="button" onClick={() => { setFeito(false); setAberto(true); }} className="btn btn-md inline-flex items-center gap-2 rounded-[10px] border border-coral/50 bg-white px-4 py-2 text-[13px] font-bold text-coral hover:bg-coral/5">
          <RotateCcw size={15} /> Restaurar de fábrica
        </button>
      </div>
      {feito && <p role="status" className="mt-3 rounded-lg bg-white px-3 py-2 text-[13px] font-semibold text-teal-deep">Pronto: o que você escolheu foi apagado e voltou ao começo.</p>}

      {aberto && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="rf-jan" onClick={(e) => { if (e.target === e.currentTarget && !pendente) fechar(); }}>
          <div className="max-h-[92vh] w-full max-w-[520px] overflow-auto rounded-2xl bg-white p-5 text-[#1a1726] shadow-2xl">
            {!confirmar ? (
              <>
                <h3 id="rf-jan" className="text-[18px] font-extrabold">O que você quer apagar?</h3>
                <p className="mt-1 text-[13px] text-[#5b5675]">Marque só o que deve voltar ao começo.</p>
                <ul className="mt-3 flex flex-col gap-2">
                  {OPCOES.map((o) => (
                    <li key={o.id}>
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#d9d5e8] px-3.5 py-3 hover:border-coral/50">
                        <input type="checkbox" checked={marcados.includes(o.id)} onChange={() => alternar(o.id)} className="mt-1 h-4 w-4 accent-[#ff6b5b]" />
                        <span>
                          <b className="block text-[14px]">{o.titulo}</b>
                          <small className="text-[12.5px] text-[#5b5675]">{o.texto}</small>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" onClick={fechar} className="btn btn-ghost btn-md">Cancelar</button>
                  <button type="button" disabled={marcados.length === 0} onClick={() => setConfirmar(true)} className="btn btn-md rounded-[10px] bg-coral px-4 py-2 text-[13px] font-bold text-white disabled:opacity-40">
                    Continuar
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 id="rf-jan" className="text-[18px] font-extrabold text-coral">Tem certeza?</h3>
                <p className="mt-2 text-[13.5px]">
                  Isso vai <b>apagar para sempre</b> e recomeçar do zero:
                </p>
                <ul className="mt-2 list-disc pl-5 text-[13.5px] font-semibold">
                  {nomes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
                <p className="mt-3 text-[12.5px] text-[#5b5675]">Não dá para desfazer. Se quiser guardar uma cópia, exporte seus dados antes.</p>
                <label htmlFor="rf-txt" className="!mt-4 !text-coral">Digite RESTAURAR para confirmar</label>
                <input id="rf-txt" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" className="input !bg-white !text-[#1a1726]" />
                {erro && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-coral">{erro}</p>}
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" disabled={pendente} onClick={() => setConfirmar(false)} className="btn btn-ghost btn-md">Voltar</button>
                  <button type="button" disabled={pendente || texto.trim().toUpperCase() !== "RESTAURAR"} onClick={apagar} className="btn btn-md rounded-[10px] bg-coral px-4 py-2 text-[13px] font-bold text-white disabled:opacity-40">
                    {pendente ? "Apagando…" : "Sim, apagar e recomeçar"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

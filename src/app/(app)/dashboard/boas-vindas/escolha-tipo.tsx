"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import Portal from "@/components/portal";
import { TIPOS_NEGOCIO, type TipoNegocio } from "@/lib/tipo-negocio-lista";
import { salvarTipoNegocio } from "./actions";

const ARTE: Record<TipoNegocio, string[]> = { produtos: ["🛍️", "📦", "🛵"], servicos: ["📅", "✨", "💬"], ambos: ["🛍️", "🎉", "📅"] };
const CTA: Record<TipoNegocio, [string, string]> = { produtos: ["Montar meu sistema", "de vendas"], servicos: ["Montar meu sistema", "de serviços"], ambos: ["Montar com", "produtos e serviços"] };

function conversa(tipo: TipoNegocio, assistente: string): [("c" | "r" | "f"), string][] {
  if (tipo === "servicos")
    return [["c", "Oi, quanto custa e quanto tempo leva?"], ["r", `Oi! Aqui é ${assistente} 😊 Te passo o valor e a duração certinhos do catálogo.`], ["f", "✨"], ["c", "Tem horário quinta?"], ["r", "Tenho 10:00 ou 15:30. Qual prefere?"]];
  if (tipo === "ambos")
    return [["c", "Vocês entregam e também fazem atendimento?"], ["r", `Fazemos os dois! Aqui é ${assistente} 🎉`], ["f", "🛍️"], ["c", "Quero levar 2 e marcar para sábado"], ["r", "Anotei o pedido e reservei sábado às 10:00. Confirmo?"]];
  return [["c", "Oi! O que vocês têm hoje?"], ["r", `Oi! Aqui é ${assistente} 😊 Olha o que separei para você:`], ["f", "🛍️"], ["c", "Quero 2. Entrega no meu bairro?"], ["r", "Entregamos! Te passo o total com a taxa. Confirmo o pedido?"]];
}

/** Capa das Boas-vindas aprovada no MVP: a Ivva pergunta o que o negócio faz, mostra o que muda e uma conversa de exemplo. */
export function CapaEscolha({
  atual,
  escolhido,
  negocio,
  assistente,
  proximo = null,
}: {
  atual: TipoNegocio;
  escolhido: boolean;
  negocio: string;
  assistente: string;
  /** a próxima parte da implantação, para o aviso "primeira parte feita" */
  proximo?: { titulo: string; href: string; etapa: number } | null;
}) {
  const [sel, setSel] = useState<TipoNegocio>(atual);
  const [confirmar, setConfirmar] = useState(false);
  const [aviso, setAviso] = useState("");
  const [salvando, iniciar] = useTransition();
  const t = TIPOS_NEGOCIO.find((x) => x.id === sel)!;
  const mesmo = escolhido && sel === atual;

  const ouvir = () => {
    const fala = new SpeechSynthesisUtterance(`Oi! Eu sou a Ivva. Vou deixar a ${negocio} atendendo e vendendo junto com você. Primeiro, me conta: o que o seu negócio faz?`);
    fala.lang = "pt-BR";
    speechSynthesis.cancel();
    speechSynthesis.speak(fala);
  };

  return (
    <section className="capa-esc">
      <div className="capa-topo">
        <Image src="/ivva/ivva.webp" alt="Ivva" width={84} height={84} priority />
        <div>
          <p className="olho">Etapa 1 de 4 · Parte 1 de 3 · Oi! Eu sou a Ivva</p>
          <h1 className="no-accent">
            O que o seu <span className="serif">negócio</span> faz?
          </h1>
          <p className="mt-1 text-[14px] text-white/85">Escolha uma vez. Eu ajusto catálogo, agenda, robô, funil e números para o seu jeito.</p>
        </div>
        <button type="button" className="btn-vidro" onClick={ouvir}>🔊 Ouvir a Ivva</button>
      </div>

      <div className="seletor">
        <div className="sel-lado">
          <div className="sel-cartoes" role="radiogroup" aria-label="O que o seu negócio faz">
            {TIPOS_NEGOCIO.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={sel === x.id}
                className={`sel-card ${escolhido && x.id === atual ? "salvo" : ""} ${sel === x.id && !(escolhido && x.id === atual) ? "previa" : ""}`}
                onClick={() => setSel(x.id)}
              >
                <span className="sel-arte" aria-hidden>
                  {ARTE[x.id].map((e, i) => <i key={e} style={{ "--i": i } as React.CSSProperties}>{e}</i>)}
                </span>
                <span className="sel-marca" aria-hidden>{sel === x.id ? "✓" : ""}</span>
                {escolhido && x.id === atual ? (
                  <span className="sel-selo">✓ Sua escolha</span>
                ) : sel === x.id ? (
                  <span className="sel-selo previa">Prévia · confirme ao lado</span>
                ) : null}
                <b>{x.nome}</b>
                <small>{x.texto}</small>
              </button>
            ))}
          </div>
          <div className="sel-muda">
            <p className="olho">O que muda no seu sistema</p>
            <ul>{t.muda.map((m) => <li key={m}>{m}</li>)}</ul>
            <button
              type="button"
              className="bt-grande"
              onClick={() => {
                if (mesmo) document.getElementById("caminho")?.scrollIntoView({ behavior: "smooth" });
                else { setAviso(""); setConfirmar(true); }
              }}
            >
              {mesmo ? <>Continuar <em>meu caminho</em></> : <>{CTA[sel][0]} <em>{CTA[sel][1]}</em></>} →
            </button>
            <p className="sel-nota">{escolhido ? `Hoje: ${TIPOS_NEGOCIO.find((x) => x.id === atual)?.nome}. Dá para trocar quando quiser.` : "Marcamos o que parece pelo seu cadastro. Confirme para personalizar."}</p>
            {escolhido && mesmo && proximo && (
              <Link href={proximo.href} className="sel-feito">
                <b>✓ Primeira parte feita.</b>
                <span>
                  Próxima parte{proximo.etapa > 1 ? ` (Etapa ${proximo.etapa})` : ""}: {proximo.titulo} →
                </span>
              </Link>
            )}
          </div>
        </div>
        <div className="fone" aria-label="Conversa de exemplo">
          <div className="fone-topo">
            <i aria-hidden>{ARTE[sel][0]}</i>
            <span><b>{negocio}</b><small>robô respondendo agora</small></span>
          </div>
          <div className="fone-tela" key={sel}>
            {conversa(sel, assistente).map(([de, texto], i) => (
              <div key={i} className={`fb ${de === "f" ? "r foto" : de}`} style={{ "--i": i } as React.CSSProperties}>{texto}</div>
            ))}
          </div>
        </div>
      </div>

      {confirmar && (
        <Portal>
          <div className="fixed inset-0 z-[70] flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label="Confirme a escolha">
            <button type="button" aria-label="Voltar" className="absolute inset-0 bg-ink-deep/60" onClick={() => setConfirmar(false)} />
            <div className="relative w-full max-w-[440px] rounded-2xl bg-surface p-6 text-ink">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-purple">Confirme a escolha</p>
              <h3 className="mt-1 text-[19px] font-extrabold">{t.nome}?</h3>
              <p className="mt-2 text-[13.5px] text-ink-soft">Essa escolha muda a personalização do sistema inteiro:</p>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px]">{t.muda.map((m) => <li key={m}>{m}</li>)}</ul>
              <p className="mt-2 text-[12.5px] text-ink-faint">Nada que você já cadastrou é apagado.</p>
              {aviso && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-coral">{aviso}</p>}
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button type="button" className="btn btn-secondary btn-md" onClick={() => setConfirmar(false)}>Voltar</button>
                <button
                  type="button"
                  autoFocus
                  disabled={salvando}
                  className={`btn btn-primary btn-md ${salvando ? "btn-loading" : ""}`}
                  onClick={() =>
                    iniciar(async () => {
                      const r = await salvarTipoNegocio(sel);
                      if (r.erro) return setAviso(r.erro);
                      setConfirmar(false);
                      if (proximo) window.location.assign(proximo.href);
                      else document.getElementById("caminho")?.scrollIntoView({ behavior: "smooth" });
                    })
                  }
                >
                  Sim, confirmar
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </section>
  );
}

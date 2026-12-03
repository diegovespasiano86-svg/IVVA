"use client";

import { useState, useTransition } from "react";
import { Check, Volume2 } from "lucide-react";
import Portal from "@/components/portal";
import { Conversa } from "@/components/janela";
import { TIPOS_NEGOCIO, type TipoNegocio } from "@/lib/tipo-negocio-lista";
import { salvarTipoNegocio } from "./actions";

const ICONE: Record<TipoNegocio, string> = { produtos: "🛍️", servicos: "📅", ambos: "✨" };

export function EscolhaTipo({ atual, escolhido }: { atual: TipoNegocio; escolhido: boolean }) {
  const [pedido, setPedido] = useState<TipoNegocio | null>(null);
  const [aviso, setAviso] = useState("");
  const [salvando, iniciar] = useTransition();
  const novo = TIPOS_NEGOCIO.find((t) => t.id === pedido);

  return (
    <section className="mb-4">
      <h2 className="text-[16px] font-extrabold">O que o seu negócio vende?</h2>
      <p className="mb-2 text-[12.5px] text-ink-soft">{escolhido ? "Você pode mudar quando quiser." : "Ainda não confirmado: marcamos o que parece pelo seu cadastro. Toque para confirmar."}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {TIPOS_NEGOCIO.map((t) => {
          const marcado = t.id === atual;
          return (
            <button key={t.id} type="button" aria-pressed={marcado} onClick={() => { setAviso(""); setPedido(t.id); }} className={`card card-lift px-4 py-3.5 text-left ${marcado ? "border-purple shadow-[0_0_0_1px_var(--purple)]" : ""}`}>
              <span className="flex items-center justify-between">
                <span aria-hidden className="text-[24px]">{ICONE[t.id]}</span>
                {marcado && <span className="flex items-center gap-1 rounded-full bg-purple/15 px-2 py-0.5 text-[11px] font-bold text-purple"><Check size={11} /> {escolhido ? "Atual" : "Sugerido"}</span>}
              </span>
              <span className="mt-1 block text-[14px] font-extrabold">{t.nome}</span>
              <span className="block text-[12.5px] text-ink-soft">{t.texto}</span>
            </button>
          );
        })}
      </div>
      {novo && (
        <Portal>
          <div className="fixed inset-0 z-[70] flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label="Confirme a escolha">
            <button type="button" aria-label="Voltar" className="absolute inset-0 bg-ink-deep/60" onClick={() => setPedido(null)} />
            <div className="relative w-full max-w-[440px] rounded-2xl bg-surface p-6 text-ink">
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-purple">Confirme a escolha</p>
              <h3 className="mt-1 text-[19px] font-extrabold">{novo.nome}?</h3>
              <p className="mt-2 text-[13.5px] text-ink-soft">Essa escolha muda a personalização do sistema inteiro:</p>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px]">{novo.muda.map((m) => <li key={m}>{m}</li>)}</ul>
              <p className="mt-2 text-[12.5px] text-ink-faint">Nada que você já cadastrou é apagado.</p>
              {aviso && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-coral">{aviso}</p>}
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button type="button" className="btn btn-secondary btn-md" onClick={() => setPedido(null)}>Voltar</button>
                <button
                  type="button"
                  autoFocus
                  disabled={salvando}
                  className={`btn btn-primary btn-md ${salvando ? "btn-loading" : ""}`}
                  onClick={() =>
                    iniciar(async () => {
                      const r = await salvarTipoNegocio(novo.id);
                      if (r.erro) return setAviso(r.erro);
                      setPedido(null);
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

export function PreviaCelular({ negocio, assistente, tipo }: { negocio: string; assistente: string; tipo: TipoNegocio }) {
  const pergunta = tipo === "servicos" ? "Oi! Quero saber sobre um horário." : tipo === "produtos" ? "Oi! O que vocês têm hoje?" : "Oi! Vocês fazem entrega e atendimento?";
  const resposta = `Oi! Aqui é ${assistente}, da ${negocio}. ${tipo === "servicos" ? "Posso te explicar os serviços e ver um horário." : tipo === "produtos" ? "Posso te mostrar os produtos e anotar o seu pedido." : "Posso mostrar os produtos, anotar pedidos e ver horários."}`;
  return (
    <section className="card mb-4 grid items-center gap-4 px-5 py-4 md:grid-cols-[1fr_320px]">
      <div>
        <p className="text-[15px] font-extrabold">Como o seu cliente vai ser recebido</p>
        <p className="mt-1 text-[13px] text-ink-soft">Uma amostra do jeito de atender. Para conversar de verdade com o robô, use o simulador.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              const fala = new SpeechSynthesisUtterance(resposta);
              fala.lang = "pt-BR";
              speechSynthesis.cancel();
              speechSynthesis.speak(fala);
            }}
          >
            <Volume2 size={13} /> Ouvir a saudação
          </button>
          <a href="/robo/simulador" className="btn btn-primary btn-sm">Testar o robô</a>
          <a href="/robo" className="btn btn-ghost btn-sm">Mudar o jeito de atender</a>
        </div>
      </div>
      <div className="rounded-[26px] border-[6px] border-ink-deep bg-surface-soft p-1.5">
        <p className="py-1 text-center text-[11.5px] font-bold">{negocio}</p>
        <Conversa falas={[{ quem: "Cliente", texto: pergunta }, { quem: assistente, texto: resposta, nossa: true }]} />
      </div>
    </section>
  );
}

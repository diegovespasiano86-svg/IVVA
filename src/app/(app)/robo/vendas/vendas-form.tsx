"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { MENSAGENS_PADRAO, MODELOS_VENDAS, VENDAS_PADRAO, textoPrazo, type MensagensVendas, type QuemFecha, type VendasConfig } from "@/lib/vendas";
import { salvarVendas } from "./actions";

const OPCAO = "flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5 text-[13px] font-semibold has-[:checked]:border-purple has-[:checked]:bg-purple/5";
const CAMPO = "w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]";

const QUEM: [QuemFecha, string, string][] = [
  ["ok", "O robô monta o pedido e a minha equipe aprova (recomendado)", "Nada é preparado sem um OK de uma pessoa."],
  ["auto", "O robô fecha sozinho", "O pedido já entra em preparo. Ideal para itens simples e baratos."],
  ["nao", "A minha equipe fecha tudo", "O robô tira dúvidas e chama uma pessoa quando o cliente quer comprar."],
];

const MENSAGENS: [keyof MensagensVendas, string, string][] = [
  ["recebido", "Pagamento recebido, aguardando a equipe", "{nome} {numero}"],
  ["aprovado", "Pedido aprovado", "{nome} {numero} {prazo}"],
  ["link_pagamento", "Aprovado, falta pagar", "{nome} {numero} {link}"],
  ["pronto", "Pronto para retirar", "{nome} {numero}"],
  ["saiu", "Saiu para entrega", "{nome} {numero}"],
  ["recusado", "Pedido recusado", "{nome} {numero} {motivo} {reembolso}"],
  ["orcamento", "Orçamento enviado", "{nome} {valor} {detalhes}"],
  ["em_andamento", "Orçamento aprovado pelo cliente", "{nome} {numero}"],
];

export default function VendasForm({
  salvo,
  jaConfigurado,
  quemFechaSalvo,
  asaasConectado,
  planoPermiteOnline,
  temPix,
}: {
  salvo: VendasConfig;
  jaConfigurado: boolean;
  quemFechaSalvo: QuemFecha;
  asaasConectado: boolean;
  planoPermiteOnline: boolean;
  temPix: boolean;
}) {
  const [resultado, acao, salvando] = useActionState(salvarVendas, undefined);
  const [c, setC] = useState<VendasConfig>(salvo);
  const [quem, setQuem] = useState<QuemFecha>(quemFechaSalvo);
  const mudar = (p: Partial<VendasConfig>) => setC((a) => ({ ...a, ...p }));
  const vende = c.pedidos || c.orcamento;
  const onlineDisponivel = asaasConectado && planoPermiteOnline;

  function usarModelo(nome: string) {
    const m = MODELOS_VENDAS.find((x) => x.nome === nome);
    if (!m) return;
    setQuem(m.quemFecha);
    setC({ ...VENDAS_PADRAO, ...m.config, modelo: m.nome, msgs: c.msgs });
  }

  const pagamentos = [c.pagar_online && "pagando pelo link da ivva", c.pagar_pix_loja && "com o Pix da loja", c.pagar_entrega && "na entrega ou retirada"].filter(Boolean);
  const exemplo: { quem: string; texto: string; cliente?: boolean }[] = [];
  if (vende) {
    exemplo.push({ quem: "Cliente", texto: c.pedidos ? "Quero 2 shakes de morango, para retirar." : "Meu carro está fazendo um barulho na frente.", cliente: true });
    if (quem === "nao") {
      exemplo.push({ quem: "Robô", texto: "Perfeito! Vou chamar a nossa equipe para fechar com você." }, { quem: "Equipe", texto: "Você recebe um alerta e continua a conversa." });
    } else if (c.pedidos && c.pagar_online && c.aprovar_quando === "depois") {
      exemplo.push({ quem: "Robô", texto: "Total R$ 28,00. Aqui está o link para pagar (Pix ou cartão)." }, { quem: "Sistema", texto: "Pagou → o pedido aparece em “Para aprovar” com alerta." });
      exemplo.push(quem === "auto" ? { quem: "Sistema", texto: "Entra direto em preparo e o cliente é avisado." } : { quem: "Equipe", texto: `Toca em Aprovar (${textoPrazo(c.tempo_preparo_min)}) → o cliente recebe a confirmação.` });
    } else if (c.pedidos && c.pagar_online) {
      exemplo.push({ quem: "Robô", texto: "Pedido enviado para a loja confirmar. Já te aviso!" }, { quem: "Equipe", texto: "Aprova → o link de pagamento vai sozinho para o cliente." }, { quem: "Sistema", texto: "Pagou → entra em preparo." });
    } else if (c.pedidos) {
      exemplo.push({ quem: "Robô", texto: "Pedido anotado! Estou confirmando com a equipe." }, { quem: "Equipe", texto: quem === "auto" ? "O pedido entra direto em preparo." : "Aprova e o cliente é avisado." });
    } else {
      exemplo.push({ quem: "Robô", texto: "Anotei! Nossa equipe vai analisar e te passa o valor." }, { quem: "Equipe", texto: "Digita o valor → o orçamento vai para o cliente." }, { quem: "Cliente", texto: "Aprovado!", cliente: true }, { quem: "Equipe", texto: "Marca “Cliente aprovou” e o serviço começa." });
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData();
        f.set("config", JSON.stringify(c));
        f.set("quem_fecha", quem);
        startTransition(() => acao(f));
      }}
      className="flex max-w-[980px] flex-col gap-4"
    >
      <section className="card px-5 py-4">
        <p className="mb-1 text-[13px] font-bold">Comece pelo tipo do seu negócio (depois ajuste o que quiser)</p>
        <p className="mb-3 text-[12.5px] text-ink-faint">Os agendamentos continuam no Calendário. Aqui você escolhe o que mais o cliente pode fazer pelo WhatsApp.</p>
        <div className="flex flex-wrap gap-2">
          {MODELOS_VENDAS.map((m) => (
            <button key={m.nome} type="button" aria-pressed={c.modelo === m.nome} onClick={() => usarModelo(m.nome)} className={`btn btn-sm ${c.modelo === m.nome ? "btn-primary" : "btn-secondary"}`}>
              {m.nome}
            </button>
          ))}
        </div>
        {c.modelo && <p className="mt-2 text-[12.5px] text-ink-soft">{MODELOS_VENDAS.find((m) => m.nome === c.modelo)?.sobre}</p>}
      </section>

      <section className="card px-5 py-4">
        <p className="text-[15px] font-bold">1. O que o cliente pode fazer pelo WhatsApp, além de marcar horário?</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className={OPCAO}>
            <input type="checkbox" checked={c.pedidos} onChange={(e) => mudar({ pedidos: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
            <span>Comprar produtos (pedidos)<span className="block text-[12px] font-normal text-ink-faint">Os itens vêm do seu Catálogo, com o preço e o estoque de lá.</span></span>
          </label>
          <label className={OPCAO}>
            <input type="checkbox" checked={c.orcamento} onChange={(e) => mudar({ orcamento: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
            <span>Pedir orçamento<span className="block text-[12px] font-normal text-ink-faint">O cliente conta o que precisa; sua equipe responde com o valor.</span></span>
          </label>
        </div>
        {!vende && <p className="mt-3 text-[12.5px] text-ink-faint">Nenhuma marcada: o robô só atende e agenda, como hoje. Os próximos passos não aparecem.</p>}
      </section>

      {vende && (
        <section className="card px-5 py-4">
          <p className="text-[15px] font-bold">2. Quem fecha a venda?</p>
          <div className="mt-3 flex flex-col gap-2">
            {QUEM.map(([v, titulo, dica]) => (
              <label key={v} className={OPCAO}>
                <input type="radio" name="quem" checked={quem === v} onChange={() => setQuem(v)} className="mt-1 accent-[var(--purple)]" />
                <span>{titulo}<span className="block text-[12px] font-normal text-ink-faint">{dica}</span></span>
              </label>
            ))}
          </div>
        </section>
      )}

      {c.pedidos && quem !== "nao" && (
        <section className="card px-5 py-4">
          <p className="text-[15px] font-bold">3. Como o cliente paga?</p>
          <div className="mt-3 flex flex-col gap-2">
            <label className={`${OPCAO} ${onlineDisponivel ? "" : "opacity-70"}`}>
              <input type="checkbox" checked={c.pagar_online} disabled={!onlineDisponivel} onChange={(e) => mudar({ pagar_online: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
              <span>
                Receber pelo Asaas, dentro da ivva (link com Pix ou cartão)
                <span className="block text-[12px] font-normal text-ink-faint">O pagamento é confirmado sozinho e a venda entra no Checkout, no estoque e nos relatórios.</span>
                {!asaasConectado && (
                  <span className="mt-1 block text-[12px] font-semibold text-coral">
                    Conecte sua conta Asaas primeiro: <Link href="/integracoes" className="underline">Integrações</Link>.
                  </span>
                )}
                {asaasConectado && !planoPermiteOnline && (
                  <span className="mt-1 block text-[12px] font-semibold text-coral">Disponível no plano Completo: <Link href="/assinatura" className="underline">ver planos</Link>.</span>
                )}
              </span>
            </label>
            <label className={OPCAO}>
              <input type="checkbox" checked={c.pagar_pix_loja} onChange={(e) => mudar({ pagar_pix_loja: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
              <span>
                Pix direto na chave da loja
                <span className="block text-[12px] font-normal text-ink-faint">O robô manda o Pix copia e cola e sua equipe confere no banco antes de marcar como recebido.</span>
                {!temPix && <span className="mt-1 block text-[12px] font-semibold text-coral">Cadastre a chave Pix da loja no <Link href="/checkout" className="underline">Checkout</Link>.</span>}
              </span>
            </label>
            <label className={OPCAO}>
              <input type="checkbox" checked={c.pagar_entrega} onChange={(e) => mudar({ pagar_entrega: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
              <span>Pagar na entrega ou na retirada<span className="block text-[12px] font-normal text-ink-faint">Dinheiro, cartão ou Pix na hora. Fica como “a receber” até a equipe marcar.</span></span>
            </label>
          </div>

          {c.pagar_online && quem === "ok" && (
            <div className="mt-4">
              <p className="mb-2 text-[13px] font-bold">Quando sua equipe aprova?</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={OPCAO}>
                  <input type="radio" name="quando" checked={c.aprovar_quando === "depois"} onChange={() => mudar({ aprovar_quando: "depois" })} className="mt-1 accent-[var(--purple)]" />
                  <span>Depois de pago (recomendado)<span className="block text-[12px] font-normal text-ink-faint">O cliente paga na hora e a equipe só confirma. Perde menos venda.</span></span>
                </label>
                <label className={OPCAO}>
                  <input type="radio" name="quando" checked={c.aprovar_quando === "antes"} onChange={() => mudar({ aprovar_quando: "antes" })} className="mt-1 accent-[var(--purple)]" />
                  <span>Antes de cobrar<span className="block text-[12px] font-normal text-ink-faint">A equipe aprova e só então o link vai para o cliente. Evita devolver dinheiro.</span></span>
                </label>
              </div>
            </div>
          )}
        </section>
      )}

      {c.pedidos && quem !== "nao" && (
        <section className="card px-5 py-4">
          <p className="text-[15px] font-bold">4. Retirada e entrega</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className={OPCAO}>
              <input type="checkbox" checked={c.retirada} onChange={(e) => mudar({ retirada: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
              Cliente retira no local
            </label>
            <label className={OPCAO}>
              <input type="checkbox" checked={c.entrega} onChange={(e) => mudar({ entrega: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
              Entrego em casa
            </label>
          </div>
          {c.entrega && (
            <div className="mt-3 grid gap-3 sm:grid-cols-[160px_1fr]">
              <label className="text-[12.5px] font-semibold">
                Taxa de entrega (R$)
                <input type="number" min={0} step="0.5" value={c.entrega_taxa} onChange={(e) => mudar({ entrega_taxa: Number(e.target.value) || 0 })} className={`${CAMPO} mt-1`} />
                <span className="block text-[11.5px] font-normal text-ink-faint">0 = sem taxa fixa.</span>
              </label>
              <label className="text-[12.5px] font-semibold">
                Regiões, taxa por bairro, pedido mínimo...
                <textarea rows={2} value={c.entrega_info} onChange={(e) => mudar({ entrega_info: e.target.value })} className={`${CAMPO} mt-1`} placeholder="Ex.: Entregamos até 5 km. Centro R$ 6, demais bairros R$ 9. Pedido mínimo R$ 25." />
              </label>
            </div>
          )}
        </section>
      )}

      {vende && quem !== "nao" && (
        <section className="card px-5 py-4">
          <p className="text-[15px] font-bold">5. Avisos para a equipe</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-[12.5px] font-semibold">
              Responder em até quantos minutos?
              <select value={c.prazo_min} onChange={(e) => mudar({ prazo_min: Number(e.target.value) })} className={`${CAMPO} mt-1`}>
                {[3, 5, 10, 15, 30, 60].map((n) => <option key={n} value={n}>{textoPrazo(n)}</option>)}
              </select>
              <span className="block text-[11.5px] font-normal text-ink-faint">Passou disso, o pedido fica vermelho na fila e o alarme repete.</span>
            </label>
            <label className="text-[12.5px] font-semibold">
              Prazo de preparo que aparece ao aprovar
              <select value={c.tempo_preparo_min} onChange={(e) => mudar({ tempo_preparo_min: Number(e.target.value) })} className={`${CAMPO} mt-1`}>
                {[10, 15, 20, 30, 40, 60, 90, 120, 240, 1440].map((n) => <option key={n} value={n}>{n === 1440 ? "1 dia" : textoPrazo(n)}</option>)}
              </select>
              <span className="block text-[11.5px] font-normal text-ink-faint">A equipe pode trocar na hora de aprovar.</span>
            </label>
          </div>
          <p className="mt-3 text-[12.5px] text-ink-soft">Os alertas tocam e vibram na tela <b>Pedidos</b>. No celular, instale o app: menu do navegador → “Adicionar à tela inicial”.</p>
        </section>
      )}

      {vende && quem !== "nao" && (
        <details className="card px-5 py-4">
          <summary className="cursor-pointer text-[15px] font-bold">6. Mensagens automáticas para o cliente (opcional)</summary>
          <p className="mb-3 mt-2 text-[12.5px] text-ink-faint">Já vêm prontas. Troque o que quiser; as palavras entre chaves são preenchidas sozinhas.</p>
          <div className="flex flex-col gap-3">
            {MENSAGENS.map(([k, titulo, chaves]) => (
              <label key={k} className="text-[12.5px] font-semibold">
                {titulo} <span className="font-normal text-ink-faint">· usa {chaves}</span>
                <textarea rows={2} maxLength={600} value={c.msgs[k]} onChange={(e) => mudar({ msgs: { ...c.msgs, [k]: e.target.value } })} className={`${CAMPO} mt-1`} />
              </label>
            ))}
            <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => mudar({ msgs: MENSAGENS_PADRAO })}>Voltar às mensagens padrão</button>
          </div>
        </details>
      )}

      {exemplo.length > 0 && (
        <section className="card px-5 py-4">
          <p className="mb-2 text-[13px] font-bold">Veja como vai funcionar{pagamentos.length ? ` (${pagamentos.join(", ")})` : ""}</p>
          <div className="flex flex-col gap-1.5">
            {exemplo.map((e, i) => (
              <div key={i} className={`max-w-[88%] rounded-[10px] border border-border px-3 py-1.5 text-[13px] ${e.cliente ? "self-start bg-surface" : e.quem === "Robô" ? "self-end bg-purple/10" : "self-center bg-amber/10"}`}>
                <span className="block text-[11px] font-bold text-ink-faint">{e.quem}</span>
                {e.texto}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={salvando} className="btn btn-primary btn-md">{salvando ? "Salvando…" : jaConfigurado ? "Salvar mudanças" : "Salvar e ligar"}</button>
        {resultado === "ok" && <span className="text-[13px] font-semibold text-emerald-700">Salvo! O robô já atende assim.</span>}
        {resultado && resultado !== "ok" && <span role="alert" className="text-[13px] font-semibold text-coral">{resultado}</span>}
      </div>
    </form>
  );
}

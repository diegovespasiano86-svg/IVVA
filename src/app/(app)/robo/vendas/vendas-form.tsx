"use client";

import type { TipoNegocio } from "@/lib/tipo-negocio-lista";

import Link from "next/link";
import { startTransition, useActionState, useMemo, useState, type ReactNode } from "react";
import {
  MENSAGENS_PADRAO,
  MODELOS_VENDAS,
  NOMES_DIA,
  ORIGENS,
  VENDAS_PADRAO,
  textoPrazo,
  type MensagensVendas,
  type QuemFecha,
  type VendasConfig,
} from "@/lib/vendas";
import { salvarVendas } from "./actions";
import { cenariosDisponiveis, simular } from "./simulacao";

const OPCAO = "flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5 text-[13px] font-semibold has-[:checked]:border-purple has-[:checked]:bg-purple/5";
const CAMPO = "w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px]";
const DICA = "block text-[11.5px] font-normal text-ink-faint";

const QUEM: [QuemFecha, string, string][] = [
  ["ok", "O robô monta e a minha equipe aprova (recomendado)", "Nada é preparado ou marcado sem um OK de uma pessoa."],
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
  ["confirmando", "Equipe ainda não aprovou (escalonamento)", "{nome} {numero}"],
  ["atraso", "Preparo passou do prazo", "{nome} {numero}"],
  ["avaliacao", "Pedido concluído (pedir avaliação)", "{nome} {link}"],
];

const PERGUNTAS_SUGERIDAS = ["O que você está procurando?", "É para quando?", "Para quantas pessoas?", "Já é cliente nosso?", "Tem alguma restrição ou alergia?"];

function Secao({ n, titulo, sobre, aberta = false, children }: { n: string; titulo: string; sobre?: string; aberta?: boolean; children: ReactNode }) {
  return (
    <details open={aberta} className="card px-5 py-4 [&>summary]:list-none">
      <summary className="cursor-pointer">
        <span className="text-[15px] font-bold">
          {n}. {titulo}
        </span>
        {sobre && <span className="mt-0.5 block text-[12.5px] font-normal text-ink-faint">{sobre}</span>}
      </summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}

function Marcar({ valor, onChange, titulo, dica, desligado }: { valor: boolean; onChange: (v: boolean) => void; titulo: string; dica?: string; desligado?: boolean }) {
  return (
    <label className={`${OPCAO} ${desligado ? "opacity-60" : ""}`}>
      <input type="checkbox" checked={valor} disabled={desligado} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-[var(--purple)]" />
      <span>
        {titulo}
        {dica && <span className={DICA}>{dica}</span>}
      </span>
    </label>
  );
}

function Numero({ titulo, valor, onChange, dica, passo = 1, max = 100000, prefixo }: { titulo: string; valor: number; onChange: (n: number) => void; dica?: string; passo?: number; max?: number; prefixo?: string }) {
  return (
    <label className="text-[12.5px] font-semibold">
      {titulo}
      <div className="mt-1 flex items-center gap-1.5">
        {prefixo && <span className="text-[13px] text-ink-faint">{prefixo}</span>}
        <input type="number" min={0} max={max} step={passo} value={valor} onChange={(e) => onChange(Math.min(max, Math.max(0, Number(e.target.value) || 0)))} className={CAMPO} />
      </div>
      {dica && <span className={DICA}>{dica}</span>}
    </label>
  );
}

export default function VendasForm({
  salvo,
  jaConfigurado,
  quemFechaSalvo,
  asaasConectado,
  planoPermiteOnline,
  temPix,
  tipo = null,
}: {
  /** o tipo escolhido na implantação: mostra primeiro os modelos que combinam */
  tipo?: TipoNegocio | null;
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
  const [cenario, setCenario] = useState("");
  const [todosModelos, setTodosModelos] = useState(false);
  const doTipo = tipo ? MODELOS_VENDAS.filter((m) => m.tipos.includes(tipo)) : MODELOS_VENDAS;
  const modelosVisiveis =
    todosModelos || !tipo ? MODELOS_VENDAS : !c.modelo || doTipo.some((m) => m.nome === c.modelo) ? doTipo : [...doTipo, ...MODELOS_VENDAS.filter((m) => m.nome === c.modelo)];
  const mudar = (p: Partial<VendasConfig>) => setC((a) => ({ ...a, ...p }));
  const mudarServ = (p: Partial<VendasConfig["servico"]>) => setC((a) => ({ ...a, servico: { ...a.servico, ...p } }));
  const vende = c.pedidos || c.orcamento;
  const fechaPelaEquipe = quem === "nao";
  const onlineDisponivel = asaasConectado && planoPermiteOnline;
  const cenarios = useMemo(() => cenariosDisponiveis(c), [c]);
  const ativo = cenarios.find((x) => x.id === cenario)?.id ?? cenarios[0]?.id ?? "";
  const conversa = useMemo(() => (ativo ? simular(c, quem, ativo) : []), [c, quem, ativo]);
  const modo = c.servicos && vende ? "Serviços e produtos juntos (modo misto)" : c.servicos ? "Só serviços (agenda)" : vende ? "Só produtos e pedidos" : "Nada ligado ainda";

  function usarModelo(nome: string) {
    const m = MODELOS_VENDAS.find((x) => x.nome === nome);
    if (!m) return;
    setQuem(m.quemFecha);
    setC({ ...VENDAS_PADRAO, ...m.config, modelo: m.nome, msgs: c.msgs, servicos: m.config.servicos ?? false });
  }

  const resumo: string[] = [];
  if (c.servicos) resumo.push(c.servico.aprovar_horario === "robo" ? "O robô marca horários direto na agenda." : c.servico.aprovar_horario === "equipe" ? "A equipe aprova cada horário." : "O robô só pré-agenda e chama a equipe.");
  if (c.pedidos) {
    resumo.push(`Pedidos de produtos: ${fechaPelaEquipe ? "a equipe fecha" : quem === "auto" ? "o robô fecha sozinho" : "o robô monta e a equipe aprova"}.`);
    if (c.horario_ativo) resumo.push("Só recebe pedidos nos horários definidos.");
    if (c.entrega) resumo.push(c.taxa_modo === "bairro" ? `Entrega com taxa por bairro (${c.areas.length} bairros).` : c.entrega_taxa > 0 ? `Entrega com taxa de R$ ${c.entrega_taxa.toFixed(2).replace(".", ",")}.` : "Entrega sem taxa fixa.");
  }
  if (c.orcamento) resumo.push("Aceita pedidos de orçamento.");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData();
        f.set("config", JSON.stringify(c));
        f.set("quem_fecha", quem);
        startTransition(() => acao(f));
      }}
      className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <section className="card px-5 py-4">
          <p className="mb-1 text-[13px] font-bold">Comece por um modelo parecido com o seu negócio (depois ajuste o que quiser)</p>
          <p className="mb-3 text-[12.5px] text-ink-faint">
            {tipo ? "Mostramos os que combinam com o que o seu negócio faz. " : ""}Nada vale antes de salvar: aqui você monta passo a passo.
          </p>
          <div className="flex flex-wrap items-stretch gap-2">
            {modelosVisiveis.map((m) => (
              <button
                key={m.nome}
                type="button"
                aria-pressed={c.modelo === m.nome}
                onClick={() => usarModelo(m.nome)}
                className={`flex min-w-[180px] max-w-[260px] flex-1 flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors ${
                  c.modelo === m.nome ? "border-purple bg-purple/10" : "border-border bg-surface hover:border-purple"
                }`}
              >
                <span className={`text-[13px] font-bold ${c.modelo === m.nome ? "text-purple" : "text-ink"}`}>{m.nome}</span>
                <small className="mt-0.5 text-[11px] leading-snug text-ink-faint">* {m.exemplos}</small>
              </button>
            ))}
          </div>
          {tipo && !todosModelos && modelosVisiveis.length < MODELOS_VENDAS.length && (
            <button type="button" onClick={() => setTodosModelos(true)} className="mt-2 text-[12.5px] font-bold text-purple">
              Ver outros modelos
            </button>
          )}
          {c.modelo && <p className="mt-2 text-[12.5px] text-ink-soft">{MODELOS_VENDAS.find((m) => m.nome === c.modelo)?.sobre}</p>}
        </section>

        <Secao n="1" titulo="O que o cliente pode fazer pelo WhatsApp?" sobre={`Agora: ${modo}.`} aberta>
          <div className="grid gap-2 sm:grid-cols-3">
            <Marcar valor={c.servicos} onChange={(v) => mudar({ servicos: v })} titulo="Marcar horário (serviços)" dica="Agenda de serviços: consultas, cortes, avaliações." />
            <Marcar valor={c.pedidos} onChange={(v) => mudar({ pedidos: v })} titulo="Comprar produtos (pedidos)" dica="Os itens vêm do Catálogo, com preço e estoque de lá." />
            <Marcar valor={c.orcamento} onChange={(v) => mudar({ orcamento: v })} titulo="Pedir orçamento" dica="O cliente conta o que precisa; sua equipe responde o valor." />
          </div>
          {c.servicos && c.pedidos && (
            <Marcar valor={c.sugerir_produto} onChange={(v) => mudar({ sugerir_produto: v })} titulo="Modo misto: sugerir um produto ao fechar um serviço" dica="O robô decide pelo tipo do item (serviço vai para a agenda, produto vai para o pedido) e pode sugerir um produto uma única vez." />
          )}
          {!c.servicos && !vende && <p className="text-[12.5px] text-coral">Marque pelo menos uma opção para o robô saber o que oferecer.</p>}
        </Secao>

        {vende && (
          <Secao n="2" titulo="Quem fecha a venda?" sobre="Vale para os pedidos e orçamentos." aberta>
            {QUEM.map(([v, titulo, dica]) => (
              <label key={v} className={OPCAO}>
                <input type="radio" name="quem" checked={quem === v} onChange={() => setQuem(v)} className="mt-1 accent-[var(--purple)]" />
                <span>
                  {titulo}
                  <span className={DICA}>{dica}</span>
                </span>
              </label>
            ))}
          </Secao>
        )}

        <Secao n="3" titulo="Como o atendimento começa" sobre="De onde o cliente vem muda a primeira conversa. O robô reconhece pelo link que a pessoa clicou ou pergunta com naturalidade.">
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-bold">Saudação e oferta por origem (opcional)</p>
            {ORIGENS.map(([k, nome]) => (
              <div key={k} className="grid gap-2 rounded-[10px] border border-border p-2.5 sm:grid-cols-2">
                <label className="text-[12px] font-semibold">
                  {nome}: como cumprimentar
                  <input value={c.origens[k]?.saudacao ?? ""} maxLength={300} onChange={(e) => mudar({ origens: { ...c.origens, [k]: { saudacao: e.target.value, oferta: c.origens[k]?.oferta ?? "" } } })} placeholder="Ex.: Oi! Vi que você veio do nosso Instagram 💜" className={`${CAMPO} mt-1`} />
                </label>
                <label className="text-[12px] font-semibold">
                  {nome}: oferta ou promoção
                  <input value={c.origens[k]?.oferta ?? ""} maxLength={300} onChange={(e) => mudar({ origens: { ...c.origens, [k]: { saudacao: c.origens[k]?.saudacao ?? "", oferta: e.target.value } } })} placeholder="Ex.: Hoje frete grátis para quem veio do anúncio" className={`${CAMPO} mt-1`} />
                </label>
              </div>
            ))}
          </div>
          <div>
            <p className="text-[13px] font-bold">O que o robô descobre antes de seguir</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PERGUNTAS_SUGERIDAS.map((p) => {
                const on = c.perguntas.includes(p);
                return (
                  <button key={p} type="button" aria-pressed={on} onClick={() => mudar({ perguntas: on ? c.perguntas.filter((x) => x !== p) : [...c.perguntas, p].slice(0, 8) })} className={`btn btn-sm ${on ? "btn-primary" : "btn-secondary"}`}>
                    {p}
                  </button>
                );
              })}
            </div>
            <label className="mt-2 block text-[12px] font-semibold">
              Outras perguntas (uma por linha)
              <textarea
                rows={2}
                defaultValue={c.perguntas.filter((p) => !PERGUNTAS_SUGERIDAS.includes(p)).join("\n")}
                onBlur={(e) => mudar({ perguntas: [...c.perguntas.filter((p) => PERGUNTAS_SUGERIDAS.includes(p)), ...e.target.value.split("\n").map((x) => x.trim()).filter(Boolean)].slice(0, 8) })}
                className={`${CAMPO} mt-1`}
              />
            </label>
          </div>
          <Marcar valor={c.recompra} onChange={(v) => mudar({ recompra: v })} titulo="Oferecer repetir o último pedido ou serviço" dica="Para cliente que já comprou: “Quer o mesmo de sempre?”" />
        </Secao>

        {c.pedidos && !fechaPelaEquipe && (
          <>
            <Secao n="4" titulo="Produtos: quando recebe pedidos e em quanto tempo" sobre="Horário, pausa rápida, limite de pedidos ao mesmo tempo e encomendas.">
              <Marcar valor={c.horario_ativo} onChange={(v) => mudar({ horario_ativo: v })} titulo="Só receber pedidos em certos horários" dica="Desmarcado: o robô aceita pedidos a qualquer hora. A pausa rápida fica na tela Pedidos." />
              {c.horario_ativo && (
                <>
                  <div className="flex flex-col gap-1.5">
                    {NOMES_DIA.map((nome, d) => {
                      const dia = c.horario[String(d)];
                      return (
                        <div key={d} className="flex flex-wrap items-center gap-2 text-[12.5px]">
                          <label className="flex w-28 items-center gap-1.5 font-semibold">
                            <input type="checkbox" checked={Boolean(dia)} onChange={(e) => mudar({ horario: { ...c.horario, [d]: e.target.checked ? { de: "18:00", ate: "23:00" } : null } })} className="accent-[var(--purple)]" />
                            {nome}
                          </label>
                          {dia ? (
                            <>
                              <input type="time" value={dia.de} onChange={(e) => mudar({ horario: { ...c.horario, [d]: { ...dia, de: e.target.value } } })} className="rounded-[8px] border border-border bg-surface px-2 py-1" aria-label={`${nome}: abre`} />
                              <span>até</span>
                              <input type="time" value={dia.ate} onChange={(e) => mudar({ horario: { ...c.horario, [d]: { ...dia, ate: e.target.value } } })} className="rounded-[8px] border border-border bg-surface px-2 py-1" aria-label={`${nome}: fecha`} />
                            </>
                          ) : (
                            <span className="text-ink-faint">fechado</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className={OPCAO}>
                      <input type="radio" name="fora" checked={c.fora_horario === "aceitar"} onChange={() => mudar({ fora_horario: "aceitar" })} className="mt-1 accent-[var(--purple)]" />
                      <span>
                        Fora do horário: anotar para a abertura
                        <span className={DICA}>O pedido fica na fila marcado para preparar quando abrir.</span>
                      </span>
                    </label>
                    <label className={OPCAO}>
                      <input type="radio" name="fora" checked={c.fora_horario === "informar"} onChange={() => mudar({ fora_horario: "informar" })} className="mt-1 accent-[var(--purple)]" />
                      <span>
                        Fora do horário: só informar quando abre
                        <span className={DICA}>O robô tira dúvidas, mas não registra pedido.</span>
                      </span>
                    </label>
                  </div>
                </>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Numero titulo="Máximo de pedidos ao mesmo tempo" valor={c.capacidade_max} onChange={(n) => mudar({ capacidade_max: n })} max={500} dica="0 = sem limite. Passou disso, o robô avisa que o prazo aumentou." />
                {c.capacidade_max > 0 && <Numero titulo="Minutos a mais quando está lotado" valor={c.capacidade_extra_min} onChange={(n) => mudar({ capacidade_extra_min: n })} max={240} />}
              </div>
              <Marcar valor={c.encomenda_ativo} onChange={(v) => mudar({ encomenda_ativo: v })} titulo="Aceitar encomenda (pedido para outro dia ou horário)" dica="Itens marcados “sob encomenda” no Catálogo só saem assim." />
              {c.encomenda_ativo && <Numero titulo="Antecedência mínima da encomenda (horas)" valor={c.encomenda_horas} onChange={(n) => mudar({ encomenda_horas: n })} max={720} />}
            </Secao>

            <Secao n="5" titulo="Produtos: retirada, entrega e valores" sobre="Taxa, bairros, pedido mínimo e frete grátis são regras de verdade: o robô recusa com educação o que não cumpre.">
              <div className="grid gap-2 sm:grid-cols-2">
                <Marcar valor={c.retirada} onChange={(v) => mudar({ retirada: v })} titulo="Cliente retira no local" />
                <Marcar valor={c.entrega} onChange={(v) => mudar({ entrega: v })} titulo="Entrego em casa" />
              </div>
              {c.entrega && (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className={OPCAO}>
                      <input type="radio" name="taxa" checked={c.taxa_modo === "fixa"} onChange={() => mudar({ taxa_modo: "fixa" })} className="mt-1 accent-[var(--purple)]" />
                      <span>
                        Taxa única
                        <span className={DICA}>Uma taxa para qualquer endereço.</span>
                      </span>
                    </label>
                    <label className={OPCAO}>
                      <input type="radio" name="taxa" checked={c.taxa_modo === "bairro"} onChange={() => mudar({ taxa_modo: "bairro" })} className="mt-1 accent-[var(--purple)]" />
                      <span>
                        Taxa por bairro
                        <span className={DICA}>Bairro fora da lista não é atendido.</span>
                      </span>
                    </label>
                  </div>
                  {c.taxa_modo === "fixa" ? (
                    <Numero titulo="Taxa de entrega (R$)" valor={c.entrega_taxa} onChange={(n) => mudar({ entrega_taxa: n })} passo={0.5} prefixo="R$" dica="0 = sem taxa." />
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {c.areas.map((a, i) => (
                        <div key={i} className="grid grid-cols-[1fr_90px_90px_auto] items-center gap-2">
                          <input value={a.nome} placeholder="Bairro" onChange={(e) => mudar({ areas: c.areas.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) })} className={CAMPO} aria-label="Bairro" />
                          <input type="number" min={0} step={0.5} value={a.taxa} onChange={(e) => mudar({ areas: c.areas.map((x, j) => (j === i ? { ...x, taxa: Number(e.target.value) || 0 } : x)) })} className={CAMPO} aria-label="Taxa em reais" title="Taxa (R$)" />
                          <input type="number" min={0} value={a.prazo_min} onChange={(e) => mudar({ areas: c.areas.map((x, j) => (j === i ? { ...x, prazo_min: Number(e.target.value) || 0 } : x)) })} className={CAMPO} aria-label="Prazo em minutos" title="Prazo (min)" />
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => mudar({ areas: c.areas.filter((_, j) => j !== i) })} aria-label="Remover bairro">
                            ✕
                          </button>
                        </div>
                      ))}
                      <p className={DICA}>Colunas: bairro · taxa (R$) · prazo de entrega (minutos).</p>
                      <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => mudar({ areas: [...c.areas, { nome: "", taxa: 0, prazo_min: 40 }] })}>
                        + Adicionar bairro
                      </button>
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Numero titulo="Entrega até (km)" valor={c.raio_km} onChange={(n) => mudar({ raio_km: n })} max={200} dica="0 = sem limite." />
                    <Numero titulo="Mínimo para entrega (R$)" valor={c.pedido_minimo_entrega} onChange={(n) => mudar({ pedido_minimo_entrega: n })} passo={1} prefixo="R$" dica="0 = usa o mínimo geral." />
                    <Numero titulo="Frete grátis acima de (R$)" valor={c.frete_gratis_acima} onChange={(n) => mudar({ frete_gratis_acima: n })} passo={1} prefixo="R$" dica="0 = nunca." />
                  </div>
                  <label className="text-[12.5px] font-semibold">
                    Recado extra sobre a entrega (opcional)
                    <textarea rows={2} value={c.entrega_info} onChange={(e) => mudar({ entrega_info: e.target.value })} className={`${CAMPO} mt-1`} placeholder="Ex.: Não entregamos em dia de chuva forte." />
                  </label>
                </>
              )}
              <Numero titulo="Pedido mínimo (R$)" valor={c.pedido_minimo} onChange={(n) => mudar({ pedido_minimo: n })} passo={1} prefixo="R$" dica="0 = sem mínimo. Vale para retirada e entrega." />
            </Secao>

            <Secao n="6" titulo="Produtos: como o cliente paga" sobre="Cada forma ligada vira uma opção para o cliente escolher.">
              <label className={`${OPCAO} ${onlineDisponivel ? "" : "opacity-70"}`}>
                <input type="checkbox" checked={c.pagar_online} disabled={!onlineDisponivel} onChange={(e) => mudar({ pagar_online: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
                <span>
                  Receber pelo Asaas, dentro da ivva (link com Pix ou cartão)
                  <span className={DICA}>O pagamento é confirmado sozinho e a venda entra no Checkout, no estoque e nos relatórios.</span>
                  {!asaasConectado && (
                    <span className="mt-1 block text-[12px] font-semibold text-coral">
                      Conecte sua conta Asaas primeiro:{" "}
                      <Link href="/integracoes" className="underline">
                        Integrações
                      </Link>
                      .
                    </span>
                  )}
                  {asaasConectado && !planoPermiteOnline && (
                    <span className="mt-1 block text-[12px] font-semibold text-coral">
                      Disponível no plano Completo:{" "}
                      <Link href="/assinatura" className="underline">
                        ver planos
                      </Link>
                      .
                    </span>
                  )}
                </span>
              </label>
              <label className={OPCAO}>
                <input type="checkbox" checked={c.pagar_pix_loja} onChange={(e) => mudar({ pagar_pix_loja: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
                <span>
                  Pix direto na chave da loja
                  <span className={DICA}>O robô manda o Pix copia e cola e sua equipe confere no banco antes de marcar como recebido.</span>
                  {!temPix && (
                    <span className="mt-1 block text-[12px] font-semibold text-coral">
                      Cadastre a chave Pix da loja no{" "}
                      <Link href="/checkout" className="underline">
                        Checkout
                      </Link>
                      .
                    </span>
                  )}
                </span>
              </label>
              <Marcar valor={c.pagar_entrega} onChange={(v) => mudar({ pagar_entrega: v })} titulo="Pagar na entrega ou na retirada" dica="Fica como “a receber” até a equipe marcar." />
              {c.pagar_entrega && (
                <div className="flex flex-col gap-2 rounded-[10px] border border-border p-3">
                  <p className="text-[12.5px] font-bold">O que aceita na hora</p>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["dinheiro", "Dinheiro"],
                        ["cartao", "Cartão (maquininha)"],
                        ["pix", "Pix"],
                      ] as const
                    ).map(([k, nome]) => {
                      const on = c.entrega_formas.includes(k);
                      return (
                        <button key={k} type="button" aria-pressed={on} onClick={() => mudar({ entrega_formas: on ? c.entrega_formas.filter((x) => x !== k) : [...c.entrega_formas, k] })} className={`btn btn-sm ${on ? "btn-primary" : "btn-secondary"}`}>
                          {nome}
                        </button>
                      );
                    })}
                  </div>
                  {c.entrega_formas.includes("dinheiro") && <Marcar valor={c.pergunta_troco} onChange={(v) => mudar({ pergunta_troco: v })} titulo="Perguntar se precisa de troco" dica="O troco aparece no cartão do pedido." />}
                </div>
              )}
              {(c.pagar_online || c.pagar_pix_loja) && c.pagar_entrega && (
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      ["nunca", "Pagar na hora é livre"],
                      ["entrega", "Entrega: pagar antes"],
                      ["sempre", "Sempre pagar antes"],
                    ] as const
                  ).map(([v, t]) => (
                    <label key={v} className={OPCAO}>
                      <input type="radio" name="antes" checked={c.pagar_antes === v} onChange={() => mudar({ pagar_antes: v })} className="mt-1 accent-[var(--purple)]" />
                      {t}
                    </label>
                  ))}
                </div>
              )}
              {c.pagar_online && quem === "ok" && (
                <div>
                  <p className="mb-2 text-[13px] font-bold">Quando sua equipe aprova?</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className={OPCAO}>
                      <input type="radio" name="quando" checked={c.aprovar_quando === "depois"} onChange={() => mudar({ aprovar_quando: "depois" })} className="mt-1 accent-[var(--purple)]" />
                      <span>
                        Depois de pago (recomendado)
                        <span className={DICA}>O cliente paga na hora e a equipe só confirma. Perde menos venda.</span>
                      </span>
                    </label>
                    <label className={OPCAO}>
                      <input type="radio" name="quando" checked={c.aprovar_quando === "antes"} onChange={() => mudar({ aprovar_quando: "antes" })} className="mt-1 accent-[var(--purple)]" />
                      <span>
                        Antes de cobrar
                        <span className={DICA}>A equipe aprova e só então o link vai para o cliente. Evita devolver dinheiro.</span>
                      </span>
                    </label>
                  </div>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Numero titulo="Desconto para pagar no Pix (%)" valor={c.desconto_pix_pct} onChange={(n) => mudar({ desconto_pix_pct: n })} max={50} passo={0.5} dica="0 = sem desconto. Vale para link e Pix da loja." />
              </div>
              <div>
                <p className="text-[12.5px] font-bold">Cupons (o robô só aceita os que você criar)</p>
                <div className="mt-1.5 flex flex-col gap-1.5">
                  {c.cupons.map((cp, i) => (
                    <div key={i} className="grid grid-cols-[1fr_90px_auto] items-center gap-2">
                      <input value={cp.codigo} placeholder="CÓDIGO" onChange={(e) => mudar({ cupons: c.cupons.map((x, j) => (j === i ? { ...x, codigo: e.target.value.toUpperCase() } : x)) })} className={CAMPO} aria-label="Código do cupom" />
                      <input type="number" min={0} max={100} value={cp.pct} onChange={(e) => mudar({ cupons: c.cupons.map((x, j) => (j === i ? { ...x, pct: Number(e.target.value) || 0 } : x)) })} className={CAMPO} aria-label="Percentual" title="% de desconto" />
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => mudar({ cupons: c.cupons.filter((_, j) => j !== i) })} aria-label="Remover cupom">
                        ✕
                      </button>
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => mudar({ cupons: [...c.cupons, { codigo: "", pct: 10 }] })}>
                    + Novo cupom
                  </button>
                </div>
              </div>
            </Secao>
          </>
        )}

        {vende && !fechaPelaEquipe && (
          <Secao n="7" titulo="Equipe, avisos e cuidado com o cliente" sobre="O que fazer quando o pedido demora e o que acontece depois que ele sai.">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[12.5px] font-semibold">
                Responder em até quantos minutos?
                <select value={c.prazo_min} onChange={(e) => mudar({ prazo_min: Number(e.target.value) })} className={`${CAMPO} mt-1`}>
                  {[3, 5, 10, 15, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {textoPrazo(n)}
                    </option>
                  ))}
                </select>
                <span className={DICA}>Passou disso, o pedido fica vermelho na fila e o alarme repete.</span>
              </label>
              <label className="text-[12.5px] font-semibold">
                Prazo de preparo que aparece ao aprovar
                <select value={c.tempo_preparo_min} onChange={(e) => mudar({ tempo_preparo_min: Number(e.target.value) })} className={`${CAMPO} mt-1`}>
                  {[10, 15, 20, 30, 40, 60, 90, 120, 240, 1440].map((n) => (
                    <option key={n} value={n}>
                      {n === 1440 ? "1 dia" : textoPrazo(n)}
                    </option>
                  ))}
                </select>
                <span className={DICA}>A equipe pode trocar na hora de aprovar.</span>
              </label>
            </div>
            <Marcar valor={c.escalonar} onChange={(v) => mudar({ escalonar: v })} titulo="Se ninguém aprovar a tempo, avisar o dono" dica="O dono recebe o alerta no celular e (se quiser) o cliente recebe um “estamos confirmando”." />
            {c.escalonar && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Numero titulo="Avisar depois de (minutos)" valor={c.escalonar_min} onChange={(n) => mudar({ escalonar_min: n })} max={240} />
                <Marcar valor={c.escalonar_avisa_cliente} onChange={(v) => mudar({ escalonar_avisa_cliente: v })} titulo="Avisar também o cliente" />
              </div>
            )}
            <Marcar valor={c.atraso_aviso} onChange={(v) => mudar({ atraso_aviso: v })} titulo="Avisar o cliente se o preparo passar do prazo" dica="Uma mensagem educada pedindo desculpas e dizendo que já está saindo." />
            {c.atraso_aviso && <Numero titulo="Tolerância depois do prazo (minutos)" valor={c.atraso_tolerancia_min} onChange={(n) => mudar({ atraso_tolerancia_min: n })} max={240} />}
            <Marcar valor={c.cliente_cancela} onChange={(v) => mudar({ cliente_cancela: v })} titulo="Cliente pode cancelar até a equipe começar o preparo" dica="O robô avisa a equipe, que decide." />
            <Marcar valor={c.avaliacao_ativo} onChange={(v) => mudar({ avaliacao_ativo: v })} titulo="Pedir avaliação depois de concluir o pedido" />
            {c.avaliacao_ativo && (
              <label className="text-[12.5px] font-semibold">
                Link para avaliar (Google, por exemplo)
                <input value={c.avaliacao_link} onChange={(e) => mudar({ avaliacao_link: e.target.value })} placeholder="https://g.page/..." className={`${CAMPO} mt-1`} />
              </label>
            )}
            <p className="text-[12.5px] text-ink-soft">
              Os alertas tocam e vibram na tela <b>Pedidos</b>. No celular, abra Pedidos e toque em “Avisar neste aparelho”.
            </p>
          </Secao>
        )}

        {c.servicos && (
          <Secao n="8" titulo="Serviços: agenda, cancelamento e orientações" sobre="O horário de funcionamento e a antecedência ficam em Configurações do negócio.">
            <div>
              <p className="mb-2 text-[13px] font-bold">Quem aprova o horário?</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    ["robo", "O robô marca direto", "O horário vai para a agenda na hora."],
                    ["equipe", "A equipe aprova", "O robô pede e a equipe confirma."],
                    ["preagenda", "Só pré-agenda", "O robô coleta e a equipe marca."],
                  ] as const
                ).map(([v, t, d]) => (
                  <label key={v} className={OPCAO}>
                    <input type="radio" name="aprovar_horario" checked={c.servico.aprovar_horario === v} onChange={() => mudarServ({ aprovar_horario: v })} className="mt-1 accent-[var(--purple)]" />
                    <span>
                      {t}
                      <span className={DICA}>{d}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Numero titulo="Cancelar/remarcar até (horas antes)" valor={c.servico.cancel_horas} onChange={(n) => mudarServ({ cancel_horas: n })} max={720} dica="0 = sem regra." />
              <Numero titulo="Máximo de remarcações" valor={c.servico.max_remarcacoes} onChange={(n) => mudarServ({ max_remarcacoes: n })} max={20} dica="0 = sem limite." />
              <Numero titulo="Intervalo entre atendimentos (min)" valor={c.servico.intervalo_min} onChange={(n) => mudarServ({ intervalo_min: n })} max={240} />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Marcar valor={c.servico.robo_remarca} onChange={(v) => mudarServ({ robo_remarca: v })} titulo="O robô pode remarcar e cancelar sozinho" dica="Desmarcado: ele chama a equipe." />
              <Marcar valor={c.servico.cancel_perde_sinal} onChange={(v) => mudarServ({ cancel_perde_sinal: v })} titulo="Fora do prazo, o sinal não é devolvido" />
              <Marcar valor={c.servico.link_calendario} onChange={(v) => mudarServ({ link_calendario: v })} titulo="Oferecer link para o cliente pôr o horário na agenda dele" dica="Depois de marcar, o robô pergunta se o cliente quer o link do Google Agenda." />
            </div>
            <label className="text-[12.5px] font-semibold">
              Convênios aceitos (opcional)
              <input value={c.servico.convenios} onChange={(e) => mudarServ({ convenios: e.target.value })} placeholder="Ex.: Unimed, Bradesco Saúde" className={`${CAMPO} mt-1`} />
            </label>
            <label className="text-[12.5px] font-semibold">
              Orientação enviada ao confirmar o horário (opcional)
              <textarea rows={2} value={c.servico.orientacoes} onChange={(e) => mudarServ({ orientacoes: e.target.value })} placeholder="Ex.: Chegue 10 min antes e traga um documento com foto." className={`${CAMPO} mt-1`} />
            </label>
            <p className="text-[12.5px] text-ink-soft">
              Sinal, orientação e regras de cada serviço ficam no{" "}
              <Link href="/catalogo" className="font-semibold underline">
                Catálogo
              </Link>
              , em “Regras de venda” do item.
            </p>
          </Secao>
        )}

        {vende && !fechaPelaEquipe && (
          <details className="card px-5 py-4">
            <summary className="cursor-pointer text-[15px] font-bold">9. Mensagens automáticas para o cliente (opcional)</summary>
            <p className="mb-3 mt-2 text-[12.5px] text-ink-faint">Já vêm prontas. Troque o que quiser; as palavras entre chaves são preenchidas sozinhas.</p>
            <div className="flex flex-col gap-3">
              {MENSAGENS.map(([k, titulo, chaves]) => (
                <label key={k} className="text-[12.5px] font-semibold">
                  {titulo} <span className="font-normal text-ink-faint">· usa {chaves}</span>
                  <textarea rows={2} maxLength={600} value={c.msgs[k]} onChange={(e) => mudar({ msgs: { ...c.msgs, [k]: e.target.value } })} className={`${CAMPO} mt-1`} />
                </label>
              ))}
              <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => mudar({ msgs: MENSAGENS_PADRAO })}>
                Voltar às mensagens padrão
              </button>
            </div>
          </details>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={salvando} className="btn btn-primary btn-md">
            {salvando ? "Salvando…" : jaConfigurado ? "Salvar mudanças" : "Salvar e ligar"}
          </button>
          {resultado === "ok" && <span className="text-[13px] font-semibold text-emerald-700">Salvo! O robô já atende assim.</span>}
          {resultado && resultado !== "ok" && (
            <span role="alert" className="text-[13px] font-semibold text-coral">
              {resultado}
            </span>
          )}
        </div>
      </div>

      <aside className="card px-4 py-4 lg:sticky lg:top-4" aria-label="Simulação">
        <p className="text-[14px] font-bold">Como vai ficar no WhatsApp</p>
        <p className="mb-2 text-[12px] text-ink-faint">Muda sozinho conforme você escolhe. Nada é enviado.</p>
        {cenarios.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {cenarios.map((x) => (
              <button key={x.id} type="button" aria-pressed={ativo === x.id} onClick={() => setCenario(x.id)} className={`btn btn-sm ${ativo === x.id ? "btn-primary" : "btn-secondary"}`}>
                {x.nome}
              </button>
            ))}
          </div>
        )}
        {conversa.length === 0 ? (
          <p className="text-[12.5px] text-ink-faint">Marque o que o cliente pode fazer para ver a conversa.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {conversa.map((e, i) => (
              <div key={i} className={`max-w-[92%] rounded-[10px] border border-border px-3 py-1.5 text-[12.5px] ${e.quem === "Cliente" ? "self-start bg-surface" : e.quem === "Robô" ? "self-end bg-purple/10" : "self-center bg-amber/10"}`}>
                <span className="block text-[10.5px] font-bold text-ink-faint">{e.quem}</span>
                {e.texto}
              </div>
            ))}
          </div>
        )}
        {resumo.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-1 text-[12.5px] font-bold">Seu robô vai fazer isto</p>
            <ul className="list-disc space-y-0.5 pl-4 text-[12px] text-ink-soft">
              {resumo.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </form>
  );
}

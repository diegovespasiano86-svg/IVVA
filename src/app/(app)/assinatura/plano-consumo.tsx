"use client";

import { useEffect, useState, useTransition } from "react";
import ComprarCreditosButton from "@/components/comprar-creditos-button";
import { VBarChart } from "@/components/vbar-chart";
import { META_FRANQUIA, META_TARIFA_SERVICO, prever, sugerirPlano, type Serie } from "@/lib/consumo";
import { PACOTE_AVULSO, RESPOSTAS_POR_CONVERSA_MEDIA, formatarNumero, nomePlano } from "@/lib/planos";
import type { ResumoUso } from "@/lib/uso-ia";
import { comprarNoCartao, lerConsumo, salvarRecarga } from "./consumo-actions";

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function Barra({ rotulo, usado, total }: { rotulo: string; usado: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((usado * 100) / total)) : 100;
  return (
    <div className="mt-4">
      <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-[13px] font-semibold">
        <span>{rotulo}</span>
        <span className="tabular-nums">
          {formatarNumero(usado)} de {formatarNumero(total)} ({pct}%)
        </span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-surface-soft" role="progressbar" aria-label={rotulo} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-[width] duration-500 ${pct >= 100 ? "bg-coral" : pct >= 90 ? "bg-amber" : "bg-teal"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

type Props = {
  plano: string;
  inicial: { resumo: ResumoUso; serie: Serie | null; lidoEm: string };
  teste: { fim: string; temCartao: boolean } | null;
  cartao: { bandeira: string; final: string } | null;
  compraNoCartao: boolean;
};

/** Plano, consumo e previsão; atualiza sozinho a cada minuto enquanto a aba está visível. */
export default function PlanoConsumo({ plano, inicial, teste, cartao, compraNoCartao }: Props) {
  const [dados, setDados] = useState(inicial);
  const [visao, setVisao] = useState<"dias" | "meses">("dias");
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [teto, setTeto] = useState(inicial.serie?.recarga?.teto ?? 1);
  const [aceito, setAceito] = useState(false);
  const [pendente, iniciar] = useTransition();

  const atualizar = async () => {
    const novo = await lerConsumo();
    if (novo.resumo) setDados({ resumo: novo.resumo, serie: novo.serie, lidoEm: novo.lidoEm });
  };

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") atualizar().catch(() => undefined);
    }, 60_000);
    return () => clearInterval(t);
  }, []);

  const { resumo: r, serie, lidoEm } = dados;
  const agora = Date.parse(lidoEm);
  const previsao = prever(r, serie, agora);
  const sugestao = sugerirPlano(plano, r, previsao, agora);
  const diasTeste = teste ? Math.max(0, Math.ceil((Date.parse(teste.fim) - agora) / 86_400_000)) : null;
  const meta = serie?.meta;
  const preco = reais(PACOTE_AVULSO.valorCentavos / 100);

  const barras =
    visao === "dias"
      ? (serie?.dias.slice(-14) ?? []).map((x) => ({ rotulo: x.d.slice(8), valor: x.n }))
      : (serie?.meses ?? []).map((x) => ({ rotulo: MESES[Number(x.m.slice(5, 7)) - 1], valor: x.plano + x.extra }));

  return (
    <section className="card mb-4 px-5 py-4" aria-label="Plano e consumo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[15px] font-extrabold">Plano {nomePlano(plano)} · consumo</p>
          <p className="text-[12.5px] text-ink-soft">
            Atualizado às {new Date(lidoEm).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })} · renova em {dia(r.renova_em)}
          </p>
        </div>
        {teste && (
          <p className="rounded-full bg-surface-soft px-3 py-1.5 text-[12.5px] font-bold">
            Teste grátis: {diasTeste === 0 ? "termina hoje" : `faltam ${diasTeste} dias`} (até {dia(teste.fim)}) · {teste.temCartao ? "cartão cadastrado" : "sem cartão"}
          </p>
        )}
      </div>

      {serie?.alerta && (
        <p role="alert" className="mt-3 rounded-[12px] border border-coral bg-coral/10 px-4 py-3 text-[13px] font-semibold text-coral">
          A Meta recusou mensagens por problema de pagamento em {dia(serie.alerta.em)}. Confira a forma de pagamento da sua conta do WhatsApp em business.facebook.com, em Cobrança e pagamentos.
        </p>
      )}

      <Barra rotulo="Conversas com a IA neste mês" usado={r.usado_plano} total={r.limite} />
      <p className="mt-1.5 text-[12.5px] text-ink-soft">
        {previsao.tipo === "acabou" && "As conversas do plano acabaram."}
        {previsao.tipo === "cedo" && "A previsão aparece depois de alguns dias de uso."}
        {previsao.tipo === "acaba" && <b>No ritmo atual, as conversas acabam em {dia(previsao.em)}.</b>}
        {previsao.tipo === "sobra" && `No ritmo atual, o plano dá até a renovação (cerca de ${formatarNumero(previsao.projetado)} conversas no mês).`}{" "}
        Uma conversa reúne as respostas da IA a um cliente em 24 horas (em média {RESPOSTAS_POR_CONVERSA_MEDIA}).
      </p>

      {meta?.desde && (
        <>
          <Barra rotulo="Mensagens de atendimento grátis da Meta (por número)" usado={meta.servico} total={META_FRANQUIA} />
          <p className="mt-1.5 text-[12.5px] text-ink-soft">
            {meta.servico > META_FRANQUIA ? `Acima da franquia: cerca de ${reais((meta.servico - META_FRANQUIA) * META_TARIFA_SERVICO)}. ` : ""}
            Quem cobra é a Meta, no cartão da sua conta do WhatsApp, não no cartão da ivva. Contagem desde {dia(meta.desde)}
            {meta.utilidade + meta.marketing > 0 ? `; no mês, ${meta.utilidade} de utilidade e ${meta.marketing} de divulgação, cobradas à parte` : ""}.
          </p>
        </>
      )}

      {serie && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[13px] font-bold">{visao === "dias" ? "Conversas por dia (14 dias)" : "Conversas por mês"}</p>
            <div className="flex gap-1">
              {(["dias", "meses"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={visao === v} onClick={() => setVisao(v)} className={`btn btn-sm ${visao === v ? "btn-primary" : "btn-secondary"}`}>
                  {v === "dias" ? "Dia" : "Mês"}
                </button>
              ))}
            </div>
          </div>
          <VBarChart itens={barras} />
        </div>
      )}

      {sugestao && (
        <p className="mt-4 rounded-[12px] bg-surface-soft px-4 py-3 text-[13px]">
          <b>Vale olhar o plano {sugestao.nome}:</b> {formatarNumero(sugestao.conversas)} conversas por {reais(sugestao.diferenca)} a mais por mês. No ritmo atual, pacotes avulsos custariam {reais(sugestao.custoPacotes)}.
          {teste ? " Atenção: trocar de plano durante o teste grátis pode encerrar o período grátis e cobrar na hora." : ""}
        </p>
      )}

      <div className="mt-4 border-t border-border pt-4">
        <p className="mb-2 text-[13px]">
          <b>Créditos avulsos:</b> {r.saldo_extra > 0 ? `${formatarNumero(r.saldo_extra)} conversas (não expiram)` : "nenhum"}
          {cartao ? ` · cartão ${cartao.bandeira} final ${cartao.final}` : ""}
        </p>
        {compraNoCartao && cartao ? (
          confirmando ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold">
                Cobrar {preco} no cartão final {cartao.final} por +{PACOTE_AVULSO.conversas} conversas?
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={pendente}
                onClick={() =>
                  iniciar(async () => {
                    setAviso(await comprarNoCartao());
                    setConfirmando(false);
                    await atualizar();
                  })
                }
              >
                {pendente ? "Cobrando…" : "Confirmar"}
              </button>
              <button type="button" className="btn btn-sm btn-secondary" disabled={pendente} onClick={() => setConfirmando(false)}>
                Cancelar
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setConfirmando(true)}>
                Comprar +{PACOTE_AVULSO.conversas} no cartão salvo · {preco}
              </button>
              <ComprarCreditosButton label="Pagar de outra forma" />
            </div>
          )
        ) : (
          <ComprarCreditosButton />
        )}

        {compraNoCartao && cartao && serie && (
          <fieldset className="mt-4 text-[13px]">
            <legend className="font-bold">Recarga automática {serie.recarga?.ativa ? "(ligada)" : "(desligada)"}</legend>
            <p className="my-1 text-ink-soft">
              Quando as conversas e os créditos acabarem, compramos +{PACOTE_AVULSO.conversas} por {preco} no seu cartão, até o limite que você escolher.
            </p>
            <label className="mr-3">
              Máximo por mês:{" "}
              <select className="input inline-block" style={{ width: "auto" }} value={teto} onChange={(e) => setTeto(Number(e.target.value))}>
                {[1, 2, 3, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "pacote" : "pacotes"} ({reais((n * PACOTE_AVULSO.valorCentavos) / 100)})
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-2 flex items-start gap-2">
              <input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} />
              <span>Autorizo a cobrança automática no meu cartão, até o máximo escolhido. Posso desligar quando quiser.</span>
            </label>
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn btn-sm btn-primary" disabled={!aceito || pendente} onClick={() => iniciar(async () => { setAviso(await salvarRecarga(true, teto)); await atualizar(); })}>
                {serie.recarga?.ativa ? "Salvar limite" : "Ligar"}
              </button>
              {serie.recarga?.ativa && (
                <button type="button" className="btn btn-sm btn-secondary" disabled={pendente} onClick={() => iniciar(async () => { setAviso(await salvarRecarga(false, teto)); await atualizar(); })}>
                  Desligar
                </button>
              )}
            </div>
          </fieldset>
        )}
        {aviso && (
          <p role="status" className={`mt-2 text-[13px] font-semibold ${aviso.ok ? "text-teal" : "text-coral"}`}>
            {aviso.texto}
          </p>
        )}
      </div>
    </section>
  );
}

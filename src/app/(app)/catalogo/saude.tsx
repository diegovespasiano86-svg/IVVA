import Link from "next/link";
import Barras from "@/components/barras";
import Janela, { Conversa } from "@/components/janela";
import KpiCard from "@/components/kpi-card";
import { CopiarLista, type ItemCatalogo } from "./catalogo-client";
import { rotuloTipo } from "@/lib/catalogo";
import type { Termos } from "@/lib/termos";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type Item = ItemCatalogo & { fotos?: { url: string }[] };

/** O que falta no catálogo, um item completo de exemplo e a visão do cliente. */
export function SaudeCatalogo({ itens }: { itens: Item[] }) {
  const venda = itens.filter((i) => i.ativo && i.tipo !== "insumo");
  const faltas = [
    ["sem foto", venda.filter((i) => !i.fotos?.length)],
    ["sem descrição", venda.filter((i) => !i.descricao?.trim())],
    ["sem preço", venda.filter((i) => !(i.preco > 0))],
  ] as const;
  const modelo = [...venda].sort((a, b) => Number(!!b.fotos?.length) + Number(!!b.descricao) - Number(!!a.fotos?.length) - Number(!!a.descricao))[0];
  const lista = venda.map((i) => `${i.nome} · ${i.preco > 0 ? brl(i.preco) : "consultar"}`).join("\n");
  return (
    <section className="card mb-4 flex flex-wrap items-center gap-2.5 px-4 py-3">
      <b className="mr-1 text-[13.5px]">Saúde do catálogo</b>
      {faltas.map(([rotulo, l]) =>
        l.length ? (
          <Janela key={rotulo} botao={`⚠️ ${l.length} ${rotulo}`} titulo={`Itens ${rotulo}`}>
            <ul className="list-disc pl-5 text-[13px]">{l.slice(0, 40).map((i) => <li key={i.id}>{i.nome}</li>)}</ul>
            <p className="mt-2 text-[12.5px] text-ink-soft">Toque no item na lista do catálogo para completar.</p>
          </Janela>
        ) : (
          <span key={rotulo} className="rounded-full bg-teal/10 px-3 py-1 text-[12px] font-bold text-teal">✅ nenhum {rotulo}</span>
        ),
      )}
      <span className="flex-1" />
      <Janela botao="👁 Ver como o cliente vê" titulo="Como o cliente recebe no WhatsApp">
        {modelo ? (
          <>
            {modelo.fotos?.[0] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={modelo.fotos[0].url} alt={modelo.nome} className="mb-2 max-h-[220px] w-full rounded-xl object-cover" />
            )}
            <Conversa falas={[{ quem: "Cliente", texto: `Quanto é ${modelo.nome}?` }, { quem: "Robô", texto: `${modelo.nome}: ${modelo.preco > 0 ? brl(modelo.preco) : "vou confirmar o valor"}. ${modelo.descricao ?? ""} ${modelo.promocao ?? ""}`.trim(), nossa: true }]} />
            <p className="mt-2 text-[12px] text-ink-faint">Amostra com o item mais completo do seu catálogo.</p>
          </>
        ) : (
          <p className="text-[13px]">Cadastre o primeiro item para ver a amostra.</p>
        )}
      </Janela>
      <Janela botao="⭐ Exemplo de item completo" titulo="Um item completo">
        <p className="text-[13.5px] font-bold">Espeto de mussarela temperada (pacote com 10) · R$ 32,90</p>
        <p className="mt-1 text-[13px]">Pacote congelado com 10 espetos. Vai direto para a chapa, cerca de 6 minutos. Validade de 90 dias.</p>
        <p className="mt-1 text-[13px]">Recado: leve 5 pacotes e a entrega é por nossa conta.</p>
        <p className="mt-2 text-[12px] text-ink-faint">Exemplo ilustrativo: nome claro, foto, descrição que responde as dúvidas, preço e um recado.</p>
      </Janela>
      {venda.length > 0 && <CopiarLista texto={lista} rotulo="📋 Copiar lista de preços" />}
      <Link href="/estoque" className="btn btn-ghost btn-sm">Insumos e estoque →</Link>
    </section>
  );
}

export function CartoesEstoque({ itens }: { itens: Item[] }) {
  const c = itens.filter((i) => i.ativo && i.controla_estoque);
  const repor = c.filter((i) => i.estoque_atual <= i.estoque_minimo);
  const valor = c.reduce((s, i) => s + i.estoque_atual * i.custo, 0);
  return (
    <div className="mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
      <KpiCard label="📦 Itens controlados" numero={c.length} href="/estoque" acao="Ver saldos" />
      <KpiCard label="⚠️ Para repor" numero={repor.length} hint={repor[0]?.nome ?? "Tudo em dia"} accent={repor.length > 0} href="/estoque?aba=analise#comprar" acao="Lista de compras" />
      <KpiCard label="💰 Valor em estoque" value={brl(valor)} hint="Pelo custo cadastrado" href="/estoque?aba=analise" acao="Analisar" />
      <KpiCard label="🔁 Movimentações" value="Histórico" href="/estoque?aba=movimentos" acao="Abrir" />
    </div>
  );
}

/** Quantos dias o saldo ainda dura no ritmo dos últimos 30 dias. */
export function Duracao({ itens, saida30 }: { itens: Item[]; saida30: Map<string, number> }) {
  const dados = itens
    .filter((i) => (saida30.get(i.id) ?? 0) > 0)
    .map((i) => ({ rotulo: i.nome, valor: Math.round(i.estoque_atual / ((saida30.get(i.id) ?? 1) / 30)) }))
    .sort((a, b) => a.valor - b.valor)
    .slice(0, 8);
  return (
    <section className="card anim-rise px-5 py-4">
      <h2 className="text-[14.5px] font-extrabold">Quanto tempo ainda dura</h2>
      <p className="mb-3 text-[12px] text-ink-soft">Dias estimados no ritmo de saída dos últimos 30 dias. Quanto menor, mais urgente.</p>
      <Barras itens={dados} formato="numero" vazio="Sem saídas suficientes para estimar ainda." />
    </section>
  );
}

/** Vitrine aprovada no MVP: cartões grandes com foto, preço e atalhos. */
export function Vitrine({ itens, termos, podeEditar, filtro }: { itens: Item[]; termos: Termos; podeEditar: boolean; filtro: string }) {
  const editar = (id: string) => `/catalogo?${new URLSearchParams({ ...(filtro !== "todos" ? { tipo: filtro } : {}), ver: "lista" })}#item-${id}`;
  return (
    <div className="vitrine">
      {itens.map((p, i) => {
        const foto = p.fotos?.[0]?.url;
        return (
          <article key={p.id} className={`vit ${p.ativo ? "" : "arq"}`}>
            {foto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="arte" src={foto} alt={p.nome} loading="lazy" />
            ) : p.tipo === "insumo" ? (
              <span className={`arte h${i % 4}`}><i>{p.nome.slice(0, 1).toUpperCase()}</i></span>
            ) : (
              <Link href={editar(p.id)} className="arte vazia"><i>＋</i><span>Sem foto<br /><b>Colocar foto</b></span></Link>
            )}
            {p.promocao ? <span className="selo">🏷️ promoção</span> : (p.fotos?.length ?? 0) > 1 ? <span className="selo">📷 {p.fotos!.length} fotos</span> : null}
            <div className="vit-corpo">
              <span className="text-[11.5px] text-ink-faint">{rotuloTipo(p.tipo, termos)}{p.categoria ? ` · ${p.categoria}` : ""}</span>
              <h3>{p.nome}</h3>
              {p.descricao && <p className="desc text-[12px] text-ink-soft">{p.descricao}</p>}
              <div className="vit-preco mt-1">
                <b>{p.tipo === "insumo" ? brl(p.custo) : p.preco > 0 ? brl(p.preco) : "Sem preço"}</b>
                {p.tipo === "servico" ? (
                  p.duracao_minutos ? <span className="rounded-full bg-surface-soft px-2 py-0.5 text-[11.5px] font-bold">{p.duracao_minutos} min</span> : null
                ) : p.controla_estoque ? (
                  <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${p.estoque_atual <= p.estoque_minimo ? "bg-coral/10 text-coral" : "bg-surface-soft"}`}>{p.estoque_atual} un.</span>
                ) : null}
              </div>
              {p.tipo !== "insumo" && p.custo > 0 && p.preco > 0 && <p className="text-[11.5px] text-ink-faint">Margem: {Math.round(((p.preco - p.custo) / p.preco) * 100)}%</p>}
              {p.promocao && <p className="mt-1"><span className="rounded-full bg-amber/10 px-2 py-0.5 text-[11.5px] font-bold text-amber">{p.promocao}</span></p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {podeEditar && <Link href={editar(p.id)} className="btn btn-primary btn-sm">Editar</Link>}
                {p.tipo !== "insumo" && (
                  <Janela botao="Ver no WhatsApp" titulo="Como o cliente vê">
                    {foto && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={foto} alt={p.nome} className="mb-2 max-h-[220px] w-full rounded-xl object-cover" />
                    )}
                    <Conversa falas={[{ quem: "Cliente", texto: `Quanto é ${p.nome}?` }, { quem: "Robô", texto: `${p.nome}: ${p.preco > 0 ? brl(p.preco) : "vou confirmar o valor"}. ${p.descricao ?? ""} ${p.promocao ?? ""}`.trim(), nossa: true }]} />
                  </Janela>
                )}
              </div>
            </div>
          </article>
        );
      })}
      {podeEditar && (
        <a href="#cadastrar" className="vit novo"><i>＋</i>Cadastrar item</a>
      )}
    </div>
  );
}

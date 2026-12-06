import Guia from "@/components/guia";
import Link from "next/link";
import { Boxes, Package } from "lucide-react";
import PageHeader from "@/components/page-header";
import EmptyState from "@/components/empty-state";
import { createClient } from "@/lib/supabase/server";
import { temRecurso } from "@/lib/planos";
import { custoDaFicha, rotuloTipo } from "@/lib/catalogo";
import { carregarTermos } from "@/lib/termos-servidor";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import type { Termos } from "@/lib/termos";
import ProdutoForm from "@/components/produto-form";
import { urlDaMidia } from "@/lib/midias";
import { LinhaItem, CopiarLista, type ItemCatalogo, type InsumoOpcao } from "./catalogo-client";
import { pode } from "@/lib/permissoes";
import BaixarCsv from "@/components/baixar-csv";
import { CartoesEstoque, Duracao, SaudeCatalogo, Vitrine } from "./saude";
import Palco from "@/components/palco";
import SubAbas from "@/components/sub-abas";

const IDS_FILTRO = ["todos", "servico", "venda", "insumo"] as const;

const ROTULO_MOVIMENTO: Record<string, string> = {
  venda: "Venda",
  uso: "Uso interno",
  entrada: "Entrada",
  ajuste: "Ajuste",
  perda: "Perda",
  estorno: "Estorno",
};

/** Mesma base de dados em duas telas: "catalogo" (produtos e serviços) e "estoque" (gestão de estoque). */
export type ModoCatalogo = "catalogo" | "estoque";

export default async function CatalogoVisao(props: { searchParams: Promise<{ tipo?: string; aba?: string; ver?: string }>; modo: ModoCatalogo }) {
  const { tipo, aba, ver } = await props.searchParams;
  const emLista = ver === "lista";
  const noEstoque = props.modo === "estoque";
  const raiz = noEstoque ? "/estoque" : "/catalogo";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes, tenant_id, tenants(plano)").eq("id", user?.id ?? "").maybeSingle();
  const ehDono = pode(perfil, "produtos");
  const podeEstoque = pode(perfil, "estoque");
  const estoqueLiberado = temRecurso((perfil?.tenants as unknown as { plano: string } | null)?.plano, "estoque");

  const termos = await carregarTermos(supabase);
  const { tipo: tipoNegocio } = await carregarTipoNegocio(supabase);
  const FILTROS = [
    { id: "todos", label: "Todos" },
    { id: "servico", label: termos.servicos },
    { id: "venda", label: termos.produto === "Produto" ? "Produtos de venda" : termos.produtos },
    { id: "insumo", label: "Insumos" },
  ];
  const filtro = IDS_FILTRO.some((f) => f === tipo) ? (tipo as string) : "todos";
  const verMovimentos = noEstoque && aba === "movimentos" && estoqueLiberado;
  const verAnalise = noEstoque && aba === "analise" && estoqueLiberado;

  const desde60 = new Date(new Date().getTime() - 60 * 24 * 3600 * 1000).toISOString();
  const [{ data: bruto }, { data: movs }, { data: consumos }, { data: movs60 }] = await Promise.all([
    supabase.from("products").select("id, tipo, nome, categoria, preco, custo, controla_estoque, estoque_atual, estoque_minimo, duracao_minutos, ativo, descricao, promocao, config_venda").order("nome"),
    verMovimentos
      ? supabase.from("stock_movements").select("id, tipo, quantidade, saldo_apos, motivo, created_at, products(nome)").order("created_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("product_consumos").select("servico_id, insumo_id, quantidade"),
    verAnalise
      ? supabase.from("stock_movements").select("product_id, tipo, quantidade, created_at").in("tipo", ["venda", "uso"]).gte("created_at", desde60).limit(5000)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  const fichas = new Map<string, { insumo_id: string; quantidade: number }[]>();
  for (const c of (consumos ?? []) as { servico_id: string; insumo_id: string; quantidade: number }[]) {
    fichas.set(c.servico_id, [...(fichas.get(c.servico_id) ?? []), { insumo_id: c.insumo_id, quantidade: c.quantidade }]);
  }
  const { data: midias } = await supabase.from("midias").select("id, path, product_id").eq("tipo", "foto").not("product_id", "is", null).order("created_at");
  const fotos = new Map<string, { id: string; path: string; url: string }[]>();
  for (const m of (midias ?? []) as { id: string; path: string; product_id: string }[]) {
    fotos.set(m.product_id, [...(fotos.get(m.product_id) ?? []), { id: m.id, path: m.path, url: urlDaMidia(process.env.NEXT_PUBLIC_SUPABASE_URL!, m.path) }]);
  }
  const tenantId = (perfil?.tenant_id as string | undefined) ?? "";
  const itens = ((bruto ?? []) as unknown as ItemCatalogo[]).map((i) => ({ ...i, preco: Number(i.preco), custo: Number(i.custo), ficha: fichas.get(i.id) ?? [], fotos: fotos.get(i.id) ?? [] }));
  const insumos: InsumoOpcao[] = itens
    .filter((i) => i.ativo && i.controla_estoque && (i.tipo === "insumo" || i.tipo === "venda"))
    .map((i) => ({ id: i.id, nome: i.nome, custo: i.custo }));
  const visiveis = noEstoque ? itens.filter((i) => i.ativo && i.controla_estoque) : itens.filter((i) => filtro === "todos" || i.tipo === filtro);
  const emAlerta = itens.filter((i) => i.ativo && i.controla_estoque && i.estoque_atual <= i.estoque_minimo).length;
  const contagem = (id: string) => (id === "todos" ? itens.length : itens.filter((i) => i.tipo === id).length);

  return (
    <div>
      <SubAbas rotulo="Áreas do catálogo" abas={[{ href: "/catalogo", rotulo: "Catálogo" }, { href: "/estoque", rotulo: "Gestão de estoque" }]} ativa={noEstoque ? "/estoque" : "/catalogo"} />
      {!noEstoque && (
        <Palco
          variante="cat"
          olho="Catálogo"
          titulo="Sua"
          realce="vitrine"
          fim="no WhatsApp"
          texto={<>Foto, preço e descrição em um lugar só. O robô mostra e vende o que está aqui.{tipoNegocio !== "produtos" && itens.filter((i) => i.ativo && i.tipo === "servico").length === 0 && <> · <b>Você presta serviços: cadastre os seus serviços abaixo.</b></>}{emAlerta > 0 && <> · <b>{emAlerta} em alerta de estoque</b></>}</>}
          numeros={[{ valor: itens.filter((i) => i.ativo && i.tipo !== "insumo").length, rotulo: "itens à venda" }, { valor: itens.filter((i) => i.ativo && i.tipo === "servico").length, rotulo: "serviços" }]}
          anel={{ pct: (itens.filter((i) => i.tipo !== "insumo" && (i.fotos?.length ?? 0) > 0).length / Math.max(1, itens.filter((i) => i.tipo !== "insumo").length)) * 100, rotulo: "com foto" }}
        >
          {ehDono && <a href="#cadastrar" className="btn-claro">＋ Cadastrar item</a>}
          {ehDono && <Link href="/catalogo/importar" className="btn-vidro">Importar de planilha</Link>}
        </Palco>
      )}
      {noEstoque && <PageHeader
        icon={noEstoque ? Boxes : Package}
        title={noEstoque ? "Gestão de estoque" : "Catálogo"}
        subtitle={
          noEstoque ? (
            <>
              {visiveis.length} {visiveis.length === 1 ? "item controlado" : "itens controlados"}
              {emAlerta > 0 && <span className="ml-1.5 font-semibold text-coral">· {emAlerta} em alerta de estoque mínimo</span>}
            </>
          ) : (
            <>
              {itens.filter((i) => i.ativo).length} itens ativos
              {emAlerta > 0 && <span className="ml-1.5 font-semibold text-coral">· {emAlerta} em alerta de estoque mínimo</span>}
            </>
          )
        }
      />}
      <Guia
        id={noEstoque ? "estoque" : "catalogo"}
        titulo={noEstoque ? "Como o estoque funciona" : "O catálogo é o que o robô vende"}
        texto={noEstoque ? "Ligue o controle nos itens que quiser acompanhar e defina um mínimo para ser avisado." : "O robô só informa o preço que estiver aqui. Capriche no nome, na descrição e na foto."}
        passos={noEstoque ? [{ titulo: "Entrou", texto: "Registre a compra como entrada." }, { titulo: "Saiu", texto: "A venda registrada no Checkout dá baixa no item controlado." }, { titulo: "Está acabando", texto: "Item abaixo do mínimo aparece em alerta." }] : [{ titulo: "Nome claro", texto: "Como o cliente pede. Ex.: pacote com 10 unidades." }, { titulo: "Preço atualizado", texto: "Mudou o preço, mude aqui: o robô passa a usar o novo." }, { titulo: "Foto", texto: "Ajuda o cliente a decidir na conversa." }]}
        atalhos={noEstoque ? [{ href: "/catalogo", label: "Abrir o catálogo" }] : [{ href: "/robo/simulador", label: "Testar o robô" }]}
      />

      {!noEstoque && <SaudeCatalogo itens={itens} />}
      {noEstoque && estoqueLiberado && <CartoesEstoque itens={itens} />}

      {noEstoque ? (
        <p className="mb-4 rounded-xl bg-surface-soft px-4 py-2.5 text-[12.5px] text-ink-soft">
          Aqui fica só o controle de quantidade: saldos, entradas, perdas e compras. Para cadastrar produtos e serviços (preço, descrição e fotos), use o{" "}
          <Link href="/catalogo" className="font-bold text-purple underline-offset-2 hover:underline">Catálogo</Link>. O controle é opcional e vale só para produtos.
        </p>
      ) : (
        <p className="mb-4 rounded-xl bg-surface-soft px-4 py-2.5 text-[12.5px] text-ink-soft">
          Seus produtos e serviços, com preço, descrição, promoção e fotos. Os preços cadastrados aqui são os que o robô informa ao cliente.
          {estoqueLiberado && (
            <>
              {" "}Para controlar quantidades, abra a{" "}
              <Link href="/estoque" className="font-bold text-purple underline-offset-2 hover:underline">Gestão de estoque</Link>.
            </>
          )}
        </p>
      )}

      {noEstoque && estoqueLiberado && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Link href="/estoque" className="tab" aria-selected={!verMovimentos && !verAnalise}>Saldos</Link>
          <Link href="/estoque?aba=movimentos" className="tab" aria-selected={verMovimentos}>Movimentações de estoque</Link>
          <Link href="/estoque?aba=analise" className="tab" aria-selected={verAnalise}>Análise e compras</Link>
        </div>
      )}

      {noEstoque && !estoqueLiberado ? (
        <div className="card">
          <EmptyState icon={Boxes} title="Gestão de estoque é do plano Profissional em diante" text="Seus produtos continuam no Catálogo e aparecem no Checkout normalmente." action={{ href: "/assinatura", label: "Ver planos" }} />
        </div>
      ) : null}

      {noEstoque && !estoqueLiberado ? null : verAnalise ? (
        <Analise termos={termos} itens={itens} insumos={insumos} movs={(movs60 ?? []) as unknown as { product_id: string; tipo: string; quantidade: number; created_at: string }[]} />
      ) : verMovimentos ? (
        !movs || movs.length === 0 ? (
          <div className="card">
            <EmptyState icon={Package} title="Nenhuma movimentação ainda" text="Vendas no Checkout, entradas, perdas e ajustes aparecem aqui, com data, quantidade e saldo." />
          </div>
        ) : (
          <div className="card overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-left text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                  <th className="px-4 py-3">Quando</th>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Qtd.</th>
                  <th className="px-4 py-3 text-right">Saldo</th>
                  <th className="px-4 py-3">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {(movs as unknown as { id: string; tipo: string; quantidade: number; saldo_apos: number; motivo: string | null; created_at: string; products: { nome: string } | null }[]).map((m) => (
                  <tr key={m.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2.5 text-ink-soft">{new Date(m.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="px-4 py-2.5 font-semibold">{m.products?.nome ?? "—"}</td>
                    <td className="px-4 py-2.5">{ROTULO_MOVIMENTO[m.tipo] ?? m.tipo}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${m.quantidade < 0 ? "text-coral" : "text-teal"}`}>{m.quantidade > 0 ? `+${m.quantidade}` : m.quantidade}</td>
                    <td className="px-4 py-2.5 text-right">{m.saldo_apos}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{m.motivo ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <>
          {ehDono && !noEstoque && <div id="cadastrar" className="scroll-mt-20" />}
          {ehDono && !noEstoque && <ProdutoForm tenantId={tenantId} estoqueLiberado={estoqueLiberado} termos={termos} />}

          {!noEstoque && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="mr-1 flex rounded-full border border-border p-0.5" role="group" aria-label="Como ver">
              {[["vitrine", "Vitrine"], ["lista", "Lista"]].map(([k, t]) => (
                <Link key={k} href={`${raiz}?${new URLSearchParams({ ...(filtro !== "todos" ? { tipo: filtro } : {}), ...(k === "lista" ? { ver: "lista" } : {}) })}`} aria-pressed={(k === "lista") === emLista} className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${(k === "lista") === emLista ? "bg-ink-deep text-white" : "text-ink-soft"}`}>{t}</Link>
              ))}
            </span>
            {FILTROS.map((f) => (
              <Link key={f.id} href={`${raiz}?${new URLSearchParams({ ...(f.id !== "todos" ? { tipo: f.id } : {}), ...(emLista ? { ver: "lista" } : {}) })}`} className="tab" aria-selected={filtro === f.id}>
                {f.label} <span className="ml-1 text-ink-faint">{contagem(f.id)}</span>
              </Link>
            ))}
          </div>
          )}

          {visiveis.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Package}
                title={noEstoque ? "Nenhum item com controle de estoque" : "Nenhum item por aqui"}
                text={noEstoque ? "Ative o controle de estoque nos produtos de venda e nos insumos, direto no Catálogo." : ehDono ? "Cadastre serviços, produtos de venda e insumos acima. Eles aparecem no Checkout; o controle de estoque é opcional em cada item." : "O administrador ainda não cadastrou itens."}
              />
            </div>
          ) : !noEstoque && !emLista ? (
            <Vitrine itens={visiveis} termos={termos} podeEditar={ehDono} filtro={filtro} />
          ) : (
            <ul className="card overflow-hidden">
              {visiveis.map((i, idx) => (
                <LinhaItem key={i.id} item={i} tenantId={tenantId} ehDono={ehDono} podeEstoque={podeEstoque} estoqueLiberado={estoqueLiberado} insumos={insumos} termos={termos} indice={idx} />
              ))}
            </ul>
          )}
          {!noEstoque && !estoqueLiberado && (
            <p className="mt-3 text-[12px] text-ink-faint">
              O catálogo está liberado no seu plano. O controle de estoque (saldo, alertas e histórico) é do plano Profissional em diante; os itens continuam aparecendo no Checkout.
            </p>
          )}
        </>
      )}
    </div>
  );
}

const dinheiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function Analise({
  termos,
  itens,
  insumos,
  movs,
}: {
  termos: Termos;
  itens: ItemCatalogo[];
  insumos: InsumoOpcao[];
  movs: { product_id: string; tipo: string; quantidade: number; created_at: string }[];
}) {
  const controlados = itens.filter((i) => i.ativo && i.controla_estoque);
  const valorCusto = controlados.reduce((s, i) => s + i.estoque_atual * i.custo, 0);
  const valorVenda = controlados.filter((i) => i.tipo === "venda").reduce((s, i) => s + i.estoque_atual * i.preco, 0);

  // Lista de compras: repor até o dobro do mínimo.
  const compras = controlados
    .filter((i) => i.estoque_atual <= i.estoque_minimo)
    .map((i) => ({ ...i, comprar: Math.max(1, Math.max(i.estoque_minimo * 2, 2) - i.estoque_atual) }))
    .sort((a, b) => a.estoque_atual - b.estoque_atual);
  const textoCompras = compras.length
    ? "Lista de compras\n" + compras.map((c) => `- ${c.nome}: comprar ${c.comprar} (saldo ${c.estoque_atual}, mínimo ${c.estoque_minimo})`).join("\n")
    : "";

  const corte30 = new Date().getTime() - 30 * 24 * 3600 * 1000;
  const saida30 = new Map<string, number>();
  const ultimoMov = new Map<string, number>();
  for (const m of movs) {
    const quando = new Date(m.created_at).getTime();
    ultimoMov.set(m.product_id, Math.max(ultimoMov.get(m.product_id) ?? 0, quando));
    if (quando >= corte30) saida30.set(m.product_id, (saida30.get(m.product_id) ?? 0) + Math.abs(m.quantidade));
  }
  const maisUsados = [...saida30]
    .map(([id, qtd]) => ({ item: itens.find((i) => i.id === id), qtd }))
    .filter((x): x is { item: ItemCatalogo; qtd: number } => Boolean(x.item))
    .sort((a, b) => b.qtd - a.qtd)
    .slice(0, 6);
  const maxUso = Math.max(1, ...maisUsados.map((x) => x.qtd));
  const parados = controlados.filter((i) => i.estoque_atual > 0 && !ultimoMov.has(i.id));
  const servicos = itens
    .filter((i) => i.ativo && i.tipo === "servico")
    .map((s) => {
      const custo = custoDaFicha(s.ficha, insumos);
      return { s, custo, margem: s.preco > 0 ? ((s.preco - custo) / s.preco) * 100 : 0, temFicha: (s.ficha?.length ?? 0) > 0 };
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { rotulo: "Valor parado em estoque (custo)", valor: dinheiro.format(valorCusto), cor: "text-ink" },
          { rotulo: "Potencial de venda em estoque", valor: dinheiro.format(valorVenda), cor: "text-teal" },
          { rotulo: "Itens para repor", valor: String(compras.length), cor: compras.length ? "text-coral" : "text-teal" },
        ].map((k, n) => (
          <div key={k.rotulo} style={{ "--d": `${n * 60}ms` } as React.CSSProperties} className="card anim-rise px-5 py-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">{k.rotulo}</p>
            <p className={`font-display text-[24px] font-extrabold ${k.cor}`}>{k.valor}</p>
          </div>
        ))}
      </div>

      <Duracao itens={controlados} saida30={saida30} />

      <section id="comprar" className="card anim-rise scroll-mt-20 px-5 py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14.5px] font-extrabold">Lista de compras</h2>
            <p className="text-[12px] text-ink-soft">Itens no mínimo ou abaixo. A sugestão repõe até o dobro do mínimo.</p>
          </div>
          {compras.length > 0 && (
            <div className="flex gap-2">
              <CopiarLista texto={textoCompras} />
              <BaixarCsv nome="lista-de-compras.csv" conteudo={["item;saldo;minimo;comprar", ...compras.map((c) => `${c.nome.replace(/;/g, ",")};${c.estoque_atual};${c.estoque_minimo};${c.comprar}`)].join("\r\n")} rotulo="Exportar" className="btn btn-secondary btn-md" />
            </div>
          )}
        </div>
        {compras.length === 0 ? (
          <p className="rounded-[12px] bg-surface-soft px-4 py-5 text-center text-[13px] text-teal">Tudo certo: nenhum item abaixo do mínimo.</p>
        ) : (
          <ul className="flex flex-col">
            {compras.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 border-b border-border py-2.5 last:border-0">
                <span className="min-w-[180px] flex-1 text-[13.5px] font-semibold">{c.nome}<span className="ml-2 text-[11.5px] font-normal text-ink-faint">{rotuloTipo(c.tipo, termos)}</span></span>
                <span className="text-[12.5px] text-ink-soft">saldo {c.estoque_atual} · mínimo {c.estoque_minimo}</span>
                <span className="rounded-full bg-coral/10 px-3 py-1 text-[12px] font-bold text-coral">comprar {c.comprar}</span>
                {c.custo > 0 && <span className="w-[90px] text-right text-[12px] text-ink-faint">≈ {dinheiro.format(c.comprar * c.custo)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card anim-rise px-5 py-4">
          <h2 className="text-[14.5px] font-extrabold">Mais saíram (30 dias)</h2>
          <p className="mb-3 text-[12px] text-ink-soft">Vendas no Checkout e consumo pelas fichas técnicas.</p>
          {maisUsados.length === 0 ? (
            <p className="rounded-[12px] bg-surface-soft px-4 py-5 text-center text-[13px] text-ink-faint">Sem saídas no período ainda.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {maisUsados.map(({ item, qtd }) => (
                <li key={item.id}>
                  <div className="mb-1 flex justify-between text-[12.5px]"><span className="font-semibold">{item.nome}</span><span className="text-ink-soft">{qtd} un.</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-soft"><div className="h-full rounded-full bg-[linear-gradient(90deg,#2fbf9f,#8b7fe8)] transition-[width] duration-700" style={{ width: `${Math.round((qtd / maxUso) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card anim-rise px-5 py-4">
          <h2 className="text-[14.5px] font-extrabold">Parados há 60 dias</h2>
          <p className="mb-3 text-[12px] text-ink-soft">Com saldo e nenhuma saída. Vale uma promoção ou rever a compra.</p>
          {parados.length === 0 ? (
            <p className="rounded-[12px] bg-surface-soft px-4 py-5 text-center text-[13px] text-teal">Nada parado: tudo teve saída.</p>
          ) : (
            <ul className="flex flex-col">
              {parados.map((i) => (
                <li key={i.id} className="flex items-center justify-between border-b border-border py-2 text-[13px] last:border-0">
                  <span className="font-semibold">{i.nome}</span>
                  <span className="text-ink-soft">{i.estoque_atual} un. · {dinheiro.format(i.estoque_atual * i.custo)} parados</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card anim-rise px-5 py-4">
        <h2 className="text-[14.5px] font-extrabold">Margem dos serviços (sobre insumos)</h2>
        <p className="mb-3 text-[12px] text-ink-soft">Preço do serviço menos o custo dos insumos da ficha técnica. Serviço sem ficha não entra na conta.</p>
        {servicos.length === 0 ? (
          <p className="rounded-[12px] bg-surface-soft px-4 py-5 text-center text-[13px] text-ink-faint">Cadastre serviços no catálogo.</p>
        ) : (
          <ul className="flex flex-col">
            {servicos.map(({ s, custo, margem, temFicha }) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 border-b border-border py-2.5 text-[13px] last:border-0">
                <span className="min-w-[180px] flex-1 font-semibold">{s.nome}</span>
                <span className="w-[90px] text-right text-ink-soft">{dinheiro.format(s.preco)}</span>
                {temFicha ? (
                  <>
                    <span className="w-[100px] text-right text-ink-faint">custo {dinheiro.format(custo)}</span>
                    <span className={`w-[70px] text-right font-bold ${margem >= 50 ? "text-teal" : margem >= 25 ? "text-ink" : "text-coral"}`}>{margem.toFixed(0)}%</span>
                  </>
                ) : (
                  <span className="text-[12px] text-ink-faint">sem ficha técnica</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

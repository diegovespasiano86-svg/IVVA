"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { temRecurso } from "@/lib/planos";
import { pode } from "@/lib/permissoes";

export type EstadoCatalogo = { erro: string | null; ok?: boolean; id?: string; primeiro?: boolean };

const TIPOS = ["servico", "venda", "insumo"] as const;
const MOTIVOS_MOVIMENTO = ["entrada", "ajuste", "perda", "uso"] as const;

async function contexto() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase
    .from("users")
    .select("tenant_id, role, permissoes, tenants(plano)")
    .eq("id", user.id)
    .maybeSingle();
  if (!perfil) return null;
  const plano = (perfil.tenants as unknown as { plano: string } | null)?.plano;
  return { supabase, tenantId: perfil.tenant_id as string, ehDono: pode(perfil, "produtos"), podeEstoque: pode(perfil, "estoque"), estoqueLiberado: temRecurso(plano, "estoque") };
}

const texto = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max) || null;

const numero = (v: FormDataEntryValue | null, padrao = 0) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : padrao;
};

function mensagemEstoque(msg: string): string {
  const m = msg.match(/estoque_insuficiente:(.*):(\d+)/);
  if (m) return `Estoque insuficiente de "${m[1]}" (restam ${m[2]}).`;
  return "Não consegui salvar agora. Tente de novo.";
}

/** Cadastra um item do catálogo (serviço, produto de venda ou insumo). Estoque é opcional e depende do plano. */
export async function criarItem(_prev: EstadoCatalogo, formData: FormData): Promise<EstadoCatalogo> {
  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada, faça login de novo." };
  if (!ctx.ehDono) return { erro: "Só o administrador cadastra itens no catálogo." };

  const tipo = String(formData.get("tipo") ?? "venda");
  const nome = String(formData.get("nome") ?? "").trim();
  if (!(TIPOS as readonly string[]).includes(tipo)) return { erro: "Escolha o tipo do item." };
  if (!nome) return { erro: "Informe o nome do item." };
  const preco = numero(formData.get("preco"));
  const custo = numero(formData.get("custo"));
  if (preco < 0 || preco > 1_000_000 || custo < 0) return { erro: "Confira os valores informados." };

  const quer = formData.get("controla_estoque") === "on" && tipo !== "servico";
  const controla = quer && ctx.estoqueLiberado;
  const inicial = controla ? Math.max(0, Math.floor(numero(formData.get("estoque_atual")))) : 0;
  const minimo = controla ? Math.max(0, Math.floor(numero(formData.get("estoque_minimo")))) : 0;
  const duracao = tipo === "servico" ? Math.floor(numero(formData.get("duracao_minutos"))) || null : null;

  const { data: criado, error } = await ctx.supabase
    .from("products")
    .insert({
      tenant_id: ctx.tenantId,
      tipo,
      nome,
      categoria: String(formData.get("categoria") ?? "").trim() || null,
      descricao: texto(formData.get("descricao"), 500),
      promocao: texto(formData.get("promocao"), 200),
      preco,
      custo,
      controla_estoque: controla,
      estoque_atual: 0,
      estoque_minimo: minimo,
      duracao_minutos: duracao,
    })
    .select("id")
    .single();
  if (error || !criado) return { erro: "Não consegui cadastrar agora. Tente de novo." };

  if (controla && inicial > 0) {
    await ctx.supabase.rpc("estoque_movimentar", { p_product_id: criado.id, p_delta: inicial, p_tipo: "entrada", p_motivo: "Estoque inicial" });
  }

  // primeiro item com preço do negócio: a tela comemora e mostra o próximo passo
  let primeiro = false;
  if (preco > 0 && tipo !== "insumo") {
    const { count } = await ctx.supabase.from("products").select("id", { count: "exact", head: true }).eq("tenant_id", ctx.tenantId).gt("preco", 0).neq("tipo", "insumo");
    primeiro = count === 1;
  }

  revalidatePath("/catalogo");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/estoque");
  revalidatePath("/checkout");
  revalidatePath("/midias");
  return { erro: null, ok: true, id: criado.id as string, primeiro };
}

/** Atualiza os dados de um item (não mexe no saldo: isso é movimentação). */
export async function editarItem(_prev: EstadoCatalogo, formData: FormData): Promise<EstadoCatalogo> {
  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada, faça login de novo." };
  if (!ctx.ehDono) return { erro: "Só o administrador edita o catálogo." };
  const id = String(formData.get("id") ?? "");
  const nome = String(formData.get("nome") ?? "").trim();
  if (!id || !nome) return { erro: "Informe o nome do item." };
  const preco = numero(formData.get("preco"));
  const custo = numero(formData.get("custo"));
  if (preco < 0 || preco > 1_000_000 || custo < 0) return { erro: "Confira os valores informados." };

  const { data: atual } = await ctx.supabase.from("products").select("tipo, controla_estoque").eq("id", id).maybeSingle();
  if (!atual) return { erro: "Item não encontrado." };
  const querControle = formData.get("controla_estoque") === "on" && atual.tipo !== "servico" && ctx.estoqueLiberado;

  const { error } = await ctx.supabase
    .from("products")
    .update({
      nome,
      categoria: String(formData.get("categoria") ?? "").trim() || null,
      descricao: texto(formData.get("descricao"), 500),
      promocao: texto(formData.get("promocao"), 200),
      preco,
      custo,
      estoque_minimo: Math.max(0, Math.floor(numero(formData.get("estoque_minimo")))),
      controla_estoque: ctx.estoqueLiberado ? querControle : atual.controla_estoque,
      duracao_minutos: atual.tipo === "servico" ? Math.floor(numero(formData.get("duracao_minutos"))) || null : null,
    })
    .eq("id", id);
  if (error) return { erro: "Não consegui salvar agora. Tente de novo." };
  revalidatePath("/catalogo");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/estoque");
  revalidatePath("/checkout");
  revalidatePath("/midias");
  return { erro: null, ok: true };
}

/** Tira o item das listas e do Checkout sem perder o histórico. */
export async function alternarAtivo(formData: FormData) {
  const ctx = await contexto();
  if (!ctx?.ehDono) return;
  const id = String(formData.get("id") ?? "");
  const ativo = formData.get("ativo") === "true";
  if (!id) return;
  await ctx.supabase.from("products").update({ ativo }).eq("id", id);
  revalidatePath("/midias");
  revalidatePath("/catalogo");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/estoque");
  revalidatePath("/checkout");
}

/** Movimenta o saldo: entrada de compra, ajuste de contagem, perda ou uso interno. Sempre com histórico. */
export async function movimentarEstoque(_prev: EstadoCatalogo, formData: FormData): Promise<EstadoCatalogo> {
  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada, faça login de novo." };
  if (!ctx.estoqueLiberado) return { erro: "O controle de estoque faz parte do plano Profissional." };
  if (!ctx.podeEstoque) return { erro: "Peça ao administrador a permissão de mexer no estoque." };
  const id = String(formData.get("id") ?? "");
  const tipo = String(formData.get("tipo") ?? "ajuste");
  const qtd = Math.floor(numero(formData.get("quantidade")));
  if (!id || !qtd || qtd === 0) return { erro: "Informe a quantidade." };
  if (!(MOTIVOS_MOVIMENTO as readonly string[]).includes(tipo)) return { erro: "Escolha o tipo do movimento." };
  // entrada soma; perda e uso subtraem; ajuste aceita o sinal digitado.
  const delta = tipo === "entrada" ? Math.abs(qtd) : tipo === "perda" || tipo === "uso" ? -Math.abs(qtd) : qtd;

  const { error } = await ctx.supabase.rpc("estoque_movimentar", {
    p_product_id: id,
    p_delta: delta,
    p_tipo: tipo,
    p_motivo: String(formData.get("motivo") ?? "").trim() || null,
  });
  if (error) return { erro: mensagemEstoque(error.message) };
  revalidatePath("/catalogo");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/estoque");
  return { erro: null, ok: true };
}

/** Atalho + / − da lista (ajuste de 1 unidade). */
export async function ajusteRapido(formData: FormData) {
  const ctx = await contexto();
  if (!ctx?.estoqueLiberado || !ctx.podeEstoque) return;
  const id = String(formData.get("id") ?? "");
  const delta = Number(formData.get("delta") ?? 0);
  if (!id || !delta) return;
  await ctx.supabase.rpc("estoque_movimentar", { p_product_id: id, p_delta: delta, p_tipo: "ajuste", p_motivo: "Ajuste rápido" });
  revalidatePath("/catalogo");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/estoque");
}

/** Salva a ficha técnica de um serviço: quais insumos ele consome e quanto, a cada atendimento. */
export async function salvarFicha(servicoId: string, linhas: { insumoId: string; quantidade: number }[]): Promise<EstadoCatalogo> {
  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada, faça login de novo." };
  if (!ctx.ehDono) return { erro: "Só o administrador edita a ficha técnica." };
  if (!ctx.estoqueLiberado) return { erro: "A ficha técnica faz parte do controle de estoque (plano Profissional)." };

  const limpas = new Map<string, number>();
  for (const l of linhas) {
    const q = Math.floor(Number(l.quantidade));
    if (!l.insumoId || !Number.isFinite(q) || q < 1 || q > 1000) return { erro: "Confira as quantidades da ficha (de 1 a 1000)." };
    limpas.set(l.insumoId, q);
  }

  const { data: servico } = await ctx.supabase.from("products").select("id, tipo").eq("id", servicoId).maybeSingle();
  if (!servico || servico.tipo !== "servico") return { erro: "Serviço não encontrado." };

  const { error: erroApagar } = await ctx.supabase.from("product_consumos").delete().eq("servico_id", servicoId);
  if (erroApagar) return { erro: "Não consegui salvar agora. Tente de novo." };
  if (limpas.size > 0) {
    const { error } = await ctx.supabase.from("product_consumos").insert(
      [...limpas].map(([insumo_id, quantidade]) => ({ tenant_id: ctx.tenantId, servico_id: servicoId, insumo_id, quantidade })),
    );
    if (error) return { erro: "Não consegui salvar agora. Tente de novo." };
  }
  revalidatePath("/catalogo");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/estoque");
  return { erro: null, ok: true };
}

export type OpcaoGrupo = { nome: string; obrigatorio: boolean; escolhas: { nome: string; preco: number }[] };
export type RegrasItem = {
  opcoes: OpcaoGrupo[];
  qtd_max: number | null;
  exige_aprovacao: boolean;
  so_retirada: boolean;
  sob_encomenda: boolean;
  sinal: { tipo: "valor" | "pct"; valor: number } | null;
  orientacoes: string;
  /** "amanha" pausa o item até a meia-noite de Brasília; "volta" tira a pausa; "manter" não mexe. */
  pausa: "amanha" | "volta" | "manter";
};

/** Salva as regras de venda de um item (opções, pausa, quantidade máxima, aprovação, só retirada, encomenda, sinal). */
export async function salvarRegrasItem(itemId: string, r: RegrasItem): Promise<EstadoCatalogo> {
  const ctx = await contexto();
  if (!ctx) return { erro: "Sessão expirada, faça login de novo." };
  if (!ctx.ehDono) return { erro: "Só o administrador muda as regras de venda." };
  const { data: item } = await ctx.supabase.from("products").select("id, tipo, config_venda").eq("id", itemId).maybeSingle();
  if (!item || item.tipo === "insumo") return { erro: "Item não encontrado." };

  const opcoes = (Array.isArray(r.opcoes) ? r.opcoes : [])
    .map((g) => ({
      nome: String(g.nome ?? "").trim().slice(0, 40),
      obrigatorio: Boolean(g.obrigatorio),
      escolhas: (Array.isArray(g.escolhas) ? g.escolhas : [])
        .map((e) => ({ nome: String(e.nome ?? "").trim().slice(0, 40), preco: Math.min(10000, Math.max(0, Number(e.preco) || 0)) }))
        .filter((e) => e.nome)
        .slice(0, 30),
    }))
    .filter((g) => g.nome && g.escolhas.length > 0)
    .slice(0, 10);

  const anterior = (item.config_venda ?? {}) as { pausado_ate?: string | null };
  let pausado_ate: string | null = anterior.pausado_ate ?? null;
  if (r.pausa === "volta") pausado_ate = null;
  if (r.pausa === "amanha") {
    const agoraBR = new Date(Date.now() - 3 * 3600 * 1000);
    const meiaNoite = Date.UTC(agoraBR.getUTCFullYear(), agoraBR.getUTCMonth(), agoraBR.getUTCDate() + 1, 3, 0, 0);
    pausado_ate = new Date(meiaNoite).toISOString();
  }
  const sinal = r.sinal && r.sinal.valor > 0 ? { tipo: r.sinal.tipo === "pct" ? "pct" : "valor", valor: Math.min(r.sinal.tipo === "pct" ? 100 : 100000, Number(r.sinal.valor)) } : null;
  const qtd = r.qtd_max && r.qtd_max > 0 ? Math.min(999, Math.floor(r.qtd_max)) : null;
  const cfg = {
    opcoes,
    qtd_max: qtd,
    exige_aprovacao: Boolean(r.exige_aprovacao),
    so_retirada: Boolean(r.so_retirada),
    sob_encomenda: Boolean(r.sob_encomenda),
    sinal,
    orientacoes: String(r.orientacoes ?? "").trim().slice(0, 500),
    pausado_ate,
  };
  const vazio = !opcoes.length && !qtd && !cfg.exige_aprovacao && !cfg.so_retirada && !cfg.sob_encomenda && !sinal && !cfg.orientacoes && !pausado_ate;
  const { error } = await ctx.supabase.from("products").update({ config_venda: vazio ? null : cfg }).eq("id", itemId);
  if (error) return { erro: "Não consegui salvar agora. Tente de novo." };
  revalidatePath("/catalogo");
  revalidatePath("/dashboard/boas-vindas");
  return { erro: null, ok: true };
}

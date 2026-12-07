"use client";

import { ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { criarItem } from "@/app/(app)/catalogo/actions";
import EditorFoto, { AcoesFoto } from "@/components/editor-foto";
import { rotuloTipo } from "@/lib/catalogo";
import { LIMITES } from "@/lib/midias";
import { prepararArquivo } from "@/lib/midias-arquivo";
import { enviarArquivos } from "@/lib/midias-envio";
import type { Termos } from "@/lib/termos";

type Tipo = "servico" | "venda" | "insumo";
type Foto = { file: File; url: string };

const dinheiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const VAZIO = { nome: "", descricao: "", preco: "", promocao: "" };

/** Cadastro único do item: foto à esquerda, dados no meio e o que o cliente recebe à direita. */
export default function ProdutoForm({ tenantId, estoqueLiberado, termos }: { tenantId: string; estoqueLiberado: boolean; termos: Termos }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<Tipo>("venda");
  const [campos, setCampos] = useState(VAZIO);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [controla, setControla] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [ok, setOk] = useState("");
  const [editando, setEditando] = useState<number | null>(null);
  const paraCliente = tipo !== "insumo";
  const mudar = (campo: keyof typeof VAZIO) => (e: { target: { value: string } }) => setCampos((c) => ({ ...c, [campo]: e.target.value }));

  async function escolher(lista: File[]) {
    const falhas: string[] = [];
    const novas: Foto[] = [];
    for (const file of lista) {
      if (fotos.length + novas.length >= LIMITES.item.foto) {
        falhas.push(`Cada item aceita até ${LIMITES.item.foto} fotos.`);
        break;
      }
      try {
        const pronto = await prepararArquivo(file);
        if (pronto.tipo !== "foto") throw new Error("aqui entram só fotos. O vídeo vai em Fotos e vídeos.");
        novas.push({ file, url: URL.createObjectURL(pronto.blob) });
      } catch (e) {
        falhas.push(`${file.name}: ${e instanceof Error ? e.message : "não consegui abrir."}`);
      }
    }
    setFotos((f) => [...f, ...novas].slice(0, LIMITES.item.foto));
    setErros(falhas);
  }

  function tirar(n: number) {
    setFotos((l) => {
      URL.revokeObjectURL(l[n].url);
      return l.filter((_, i) => i !== n);
    });
  }

  function usarComoCapa(n: number) {
    setFotos((l) => [l[n], ...l.filter((_, i) => i !== n)]);
  }

  function trocarEditada(n: number, arquivo: File) {
    setFotos((l) => l.map((f, i) => {
      if (i !== n) return f;
      URL.revokeObjectURL(f.url);
      return { file: arquivo, url: URL.createObjectURL(arquivo) };
    }));
    setEditando(null);
  }

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (salvando) return;
    setSalvando(true);
    setErros([]);
    setOk("");
    const r = await criarItem({ erro: null }, new FormData(e.currentTarget));
    if (r.erro || !r.id) {
      setErros([r.erro ?? "Não consegui cadastrar agora. Tente de novo."]);
      setSalvando(false);
      return;
    }
    const falhas = paraCliente && fotos.length > 0 ? await enviarArquivos(tenantId, r.id, "foto", fotos.map((f) => f.file), LIMITES.item.foto, LIMITES.total.foto) : [];
    setErros(falhas.length ? ["O item foi salvo, mas a foto não: coloque de novo na lista.", ...falhas] : []);
    setOk(`"${campos.nome}" cadastrado. Já aparece no Catálogo e em Fotos e vídeos.${r.primeiro ? " Primeiro item com preço! Cadastre mais ou volte para a implantação." : ""}`);
    fotos.forEach((f) => URL.revokeObjectURL(f.url));
    setFotos([]);
    setCampos(VAZIO);
    setControla(false);
    form.current?.reset();
    setSalvando(false);
    router.refresh();
  }

  return (
    <form ref={form} onSubmit={salvar} className="card mb-5 px-4 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14.5px] font-extrabold">Cadastrar item</p>
        <div role="radiogroup" aria-label="Tipo do item" className="flex flex-wrap gap-1.5">
          {([["venda", rotuloTipo("venda", termos)], ["servico", termos.servico], ["insumo", "Insumo de uso"]] as const).map(([id, rotulo]) => (
            <button key={id} type="button" role="radio" aria-checked={tipo === id} onClick={() => setTipo(id)} className={`btn btn-sm ${tipo === id ? "btn-primary" : "btn-secondary"}`}>{rotulo}</button>
          ))}
        </div>
        <input type="hidden" name="tipo" value={tipo} />
      </div>

      <div className="flex flex-col gap-4 md:flex-row">
        {paraCliente && (
          <div className="w-full shrink-0 md:w-[210px]">
            <div className="relative w-full max-w-[260px] md:max-w-none">
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void escolher(Array.from(e.dataTransfer.files));
              }}
              className="flex aspect-square w-full max-w-[260px] flex-col items-center justify-center gap-2 overflow-hidden rounded-[14px] border-2 border-dashed border-border text-center text-[13px] font-semibold text-ink-soft transition-colors hover:border-purple hover:bg-purple/5 hover:text-purple md:max-w-none"
            >
              {fotos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fotos[0].url} alt="Foto principal" className="h-full w-full object-cover" />
              ) : (
                <>
                  <ImagePlus size={30} aria-hidden="true" />
                  Colocar foto
                  <span className="px-3 text-[11.5px] font-normal text-ink-faint">Clique ou arraste. Até {LIMITES.item.foto}.</span>
                </>
              )}
            </button>
            {fotos[0] && <AcoesFoto rotulo="a foto principal" aoEditar={() => setEditando(0)} aoExcluir={() => tirar(0)} />}
            </div>
            {fotos.length > 0 && (
              <div className="mt-2 flex gap-2">
                {fotos.map((f, n) => (
                  <div key={f.url} className="relative rounded-[8px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={`Foto ${n + 1}`} className="h-16 w-16 rounded-[8px] border border-border object-cover" />
                    <AcoesFoto tamanho="sm" capa={n === 0} aoCapa={() => usarComoCapa(n)} rotulo={`a foto ${n + 1}`} aoEditar={() => setEditando(n)} aoExcluir={() => tirar(n)} />
                  </div>
                ))}
                {fotos.length < LIMITES.item.foto && <button type="button" aria-label="Mais uma foto" onClick={() => input.current?.click()} className="h-16 w-16 rounded-[8px] border-2 border-dashed border-border text-[18px] text-ink-faint hover:border-purple hover:text-purple">+</button>}
              </div>
            )}
            <input ref={input} type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; void escolher(l); }} />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div>
            <label htmlFor="p-nome" className="!mb-1">Nome</label>
            <input id="p-nome" name="nome" required value={campos.nome} onChange={mudar("nome")} maxLength={120} placeholder={tipo === "servico" ? "Ex.: Limpeza de pele" : "Ex.: Espeto de mussarela temperada"} className="input" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">Como o cliente chama o item.</p>
          </div>
          {paraCliente && (
            <div>
              <label htmlFor="p-desc" className="!mb-1">Descrição <span className="font-normal text-ink-faint">(opcional)</span></label>
              <textarea id="p-desc" name="descricao" value={campos.descricao} onChange={mudar("descricao")} maxLength={500} rows={2} placeholder="Peso, sabor, o que vem junto, como preparar" className="input !h-auto w-full !py-2" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">O robô usa este texto para explicar: o que é, o que vem junto e como usar ou se preparar.</p>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            {tipo !== "servico" && (
              <div>
                <label htmlFor="p-custo" className="!mb-1">Custo (R$) <span className="font-normal text-ink-faint">se souber</span></label>
                <input id="p-custo" name="custo" type="number" step="0.01" min="0" placeholder="0,00" className="input w-[140px]" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">Só você vê. Calcula a margem.</p>
              </div>
            )}
            {paraCliente && (
              <div>
                <label htmlFor="p-preco" className="!mb-1">Valor de venda (R$)</label>
                <input id="p-preco" name="preco" type="number" step="0.01" min="0" value={campos.preco} onChange={mudar("preco")} placeholder="0,00" className="input w-[140px]" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">É o único preço que o robô informa.</p>
              </div>
            )}
            {tipo === "servico" && (
              <div>
                <label htmlFor="p-dur" className="!mb-1">Duração (min)</label>
                <input id="p-dur" name="duracao_minutos" type="number" min="5" step="5" placeholder="60" className="input w-[110px]" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">Tempo que ocupa na agenda.</p>
              </div>
            )}
            <div className="min-w-[130px] flex-1">
              <label htmlFor="p-cat" className="!mb-1">Categoria <span className="font-normal text-ink-faint">(opcional)</span></label>
              <input id="p-cat" name="categoria" placeholder="Ex.: Espetos" className="input" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">Agrupa o catálogo.</p>
            </div>
          </div>
          {paraCliente && (
            <div>
              <label htmlFor="p-promo" className="!mb-1">Promoção ou recado <span className="font-normal text-ink-faint">(opcional, o robô conta ao cliente)</span></label>
              <input id="p-promo" name="promocao" value={campos.promocao} onChange={mudar("promocao")} maxLength={200} placeholder="Ex.: leve 5 e ganhe 1 até sexta" className="input" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">Recado que o robô conta junto com o preço.</p>
            </div>
          )}
          {tipo !== "servico" && estoqueLiberado && (
            <div className="flex flex-wrap items-end gap-3 rounded-[12px] bg-surface-soft px-3.5 py-3">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold">
                <input className="toggle" type="checkbox" name="controla_estoque" checked={controla} onChange={(e) => setControla(e.target.checked)} />
                Controlar estoque deste item
              </label>
              {controla && (
                <>
                  <div>
                    <label htmlFor="p-qtd" className="!mb-1">Quantidade atual</label>
                    <input id="p-qtd" name="estoque_atual" type="number" min="0" placeholder="10" className="input w-[110px]" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">Quantas existem agora.</p>
                  </div>
                  <div>
                    <label htmlFor="p-min" className="!mb-1">Avisar quando restar</label>
                    <input id="p-min" name="estoque_minimo" type="number" min="0" placeholder="3" className="input w-[110px]" />
<p className="mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-faint">Abaixo disso a ivva avisa.</p>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {paraCliente && (
          <aside aria-label="Como o cliente recebe" className="w-full shrink-0 rounded-[14px] bg-surface-soft p-3 xl:w-[220px] md:hidden xl:block">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Como o cliente vê</p>
            <div className="rounded-[12px] bg-surface p-1.5 text-[12.5px]">
              {fotos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fotos[0].url} alt="" className="h-[120px] w-full rounded-[8px] object-cover" />
              ) : (
                <div className="flex h-[90px] items-center justify-center rounded-[8px] border border-dashed border-border text-[11.5px] font-semibold text-ink-faint">Foto não disponível</div>
              )}
              <p className="px-1.5 pt-1.5 font-bold">{campos.nome || "Nome do item"}</p>
              <p className="px-1.5">{Number(campos.preco) > 0 ? dinheiro.format(Number(campos.preco)) : <span className="text-ink-faint">Sem preço</span>}</p>
              {campos.descricao && <p className="line-clamp-3 px-1.5 text-ink-soft">{campos.descricao}</p>}
              {campos.promocao && <p className="m-1.5 rounded-[8px] bg-teal/10 px-2 py-1 font-semibold text-teal">{campos.promocao}</p>}
            </div>
          </aside>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={salvando} className="btn btn-primary btn-md disabled:opacity-60">{salvando ? "Salvando…" : "Salvar no catálogo"}</button>
        {ok && <span role="status" className="text-[12.5px] font-semibold text-teal">{ok}</span>}
      </div>
      {erros.map((m) => <p key={m} role="alert" className="mt-1.5 text-[12.5px] font-semibold text-coral">{m}</p>)}
      {editando !== null && fotos[editando] && (
        <EditorFoto fonte={fotos[editando].file} aoFechar={() => setEditando(null)} aoSalvar={(arquivo) => trocarEditada(editando, arquivo)} />
      )}
    </form>
  );
}

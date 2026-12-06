import { resumoHorario, type HorariosSemana } from "@/lib/horario";
import { Lightbulb, Wand2 } from "lucide-react";
import AbasRobo from "@/components/abas-robo";
import OutrasFormas from "./outras-formas";
import { createClient } from "@/lib/supabase/server";
import { confirmarSugestaoConhecimento, ignorarSugestaoConhecimento } from "./actions";
import { organizarAutomaticamente } from "./blocos-actions";
import { CATEGORIAS, CATEGORIAS_VISIVEIS, LIMITE_TEXTO_LONGO, type CategoriaId } from "@/lib/blocos-conhecimento";
import Organizador from "./organizador";
import GuiaIvva from "./guia-ivva";
import { carregarImplantacao } from "@/lib/implantacao";
import { linkBloco } from "@/lib/implantacao-link";
import ArquivoItem from "./arquivo-item";
import NichoSeletor from "./nicho-seletor";
import BlocoCard, { type EntradaBloco } from "./bloco-card";
import DividirTexto from "./dividir-texto";
import Auditoria from "./auditoria";

// A leitura de um texto grande com IA pode passar do tempo padrão.
export const maxDuration = 60;

export default async function BaseConhecimentoPage() {
  const supabase = await createClient();

  const [{ data: entradas }, { data: arquivos }, { data: sugestoes }, { data: tenant }, imp] = await Promise.all([
    supabase.from("knowledge_base").select("id, conteudo, categoria, created_at").order("created_at", { ascending: true }),
    supabase
      .from("knowledge_files")
      .select("id, nome_arquivo, storage_path, tamanho_bytes, status, erro, entradas_geradas, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("knowledge_base_sugestoes")
      .select("id, pergunta_cliente, conteudo_sugerido, created_at")
      .eq("confirmado", false)
      .order("created_at", { ascending: false }),
    supabase.from("tenants").select("segmento, identidade_assistente, horarios_semana").maybeSingle(),
    carregarImplantacao(supabase),
  ]);
  const guia = imp.guia;
  const semanaAgenda = tenant?.horarios_semana as HorariosSemana | null;
  const horarioAgenda = semanaAgenda && Object.keys(semanaAgenda).length ? { resumo: resumoHorario(semanaAgenda), horas: [...new Set(Object.values(semanaAgenda).flatMap((d) => [d.abre, d.fecha]))] } : undefined;

  const arquivosComUrl = await Promise.all(
    (arquivos ?? []).map(async (a) => {
      const { data } = await supabase.storage.from("base-conhecimento").createSignedUrl(a.storage_path, 60 * 10);
      return { ...a, urlDownload: data?.signedUrl ?? null };
    }),
  );

  const todas = entradas ?? [];
  const longos = todas.filter((e) => e.conteudo.length > LIMITE_TEXTO_LONGO);
  const curtas = todas.filter((e) => e.conteudo.length <= LIMITE_TEXTO_LONGO);

  const porTema = new Map<CategoriaId, EntradaBloco[]>();
  const semTema: EntradaBloco[] = [];
  for (const e of curtas) {
    const item = { id: e.id, conteudo: e.conteudo };
    if (e.categoria && CATEGORIAS.some((c) => c.id === e.categoria)) {
      const k = e.categoria as CategoriaId;
      porTema.set(k, [...(porTema.get(k) ?? []), item]);
    } else semTema.push(item);
  }
  // O bloco de preços só aparece para quem ainda tem textos antigos nele.
  const temasAMostrar = CATEGORIAS.filter((c) => c.id !== "precos" || (porTema.get("precos")?.length ?? 0) > 0);
  const temasPreenchidos = temasAMostrar.filter((c) => (porTema.get(c.id)?.length ?? 0) > 0).length;

  return (
    <div>
      <AbasRobo ativa="/base-conhecimento" />
      <p className="mb-3 text-[12.5px] font-semibold text-ink-soft">
        {curtas.length} {curtas.length === 1 ? "item" : "itens"} · {temasPreenchidos} de {CATEGORIAS_VISIVEIS.length} assuntos preenchidos
      </p>

      <GuiaIvva guia={guia} geral={imp.atual ? { pct: imp.pct, href: linkBloco(imp.atual.k), falta: imp.atual.titulo } : undefined} />

      {/* ---- cole tudo: a Ivva separa e cadastra ---- */}
      <section className="card mb-5 px-5 py-4">
        <h2 className="text-[15px] font-extrabold">Cole tudo ou envie um arquivo</h2>
        <p className="mb-3 text-[12.5px] text-ink-soft">
          A Ivva lê e separa sozinha: personalidade, regras, horários, serviços, produtos, preços e o restante da base. Você confere e cadastra de uma vez.
        </p>
        <Organizador principal />
      </section>

      {/* ---- passo 1: nicho ---- */}
      <NichoSeletor segmentoAtual={tenant?.segmento ?? null} totalItens={curtas.length} />

      {/* ---- texto corrido ---- */}
      {longos.map((l) => (
        <DividirTexto key={l.id} id={l.id} conteudo={l.conteudo} />
      ))}

      <Auditoria
        base={curtas.map((e) => ({ id: e.id, texto: e.conteudo }))}
        regras={(tenant?.identidade_assistente as { regras?: string[] } | null)?.regras ?? []}
      />

      {/* ---- sugestões vindas do SAC ---- */}
      {sugestoes && sugestoes.length > 0 && (
        <section className="mb-5">
          <p className="mb-2 flex items-center gap-1.5 text-[13px] font-extrabold text-purple">
            <Lightbulb size={16} /> Sugestões vindas do SAC
            <span className="font-medium text-ink-faint">({sugestoes.length}): geradas quando um humano resolveu algo que o robô não sabia</span>
          </p>
          <div className="flex flex-col gap-2">
            {sugestoes.map((s) => (
              <div key={s.id} className="card flex flex-col gap-2 border-purple/30 bg-[#f6f4fe] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  {s.pergunta_cliente && <p className="mb-1 text-[11.5px] font-semibold text-ink-faint">Cliente perguntou: {s.pergunta_cliente}</p>}
                  <p className="text-[13px] font-semibold">{s.conteudo_sugerido}</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <form action={ignorarSugestaoConhecimento}>
                    <input type="hidden" name="sugestao_id" value={s.id} />
                    <button type="submit" className="btn btn-secondary btn-sm">
                      Ignorar
                    </button>
                  </form>
                  <form action={confirmarSugestaoConhecimento}>
                    <input type="hidden" name="sugestao_id" value={s.id} />
                    <button type="submit" className="btn btn-primary btn-sm">
                      Adicionar à base
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <OutrasFormas />

      {/* ---- blocos ---- */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold">Seus blocos</h2>
            <p className="text-[12.5px] text-ink-soft">Clique num bloco para abrir, editar ou mover itens entre blocos.</p>
          </div>
          {semTema.length > 0 && (
            <form action={organizarAutomaticamente}>
              <button type="submit" className="btn btn-secondary btn-md">
                <Wand2 size={15} /> Organizar {semTema.length} {semTema.length === 1 ? "item" : "itens"} automaticamente
              </button>
            </form>
          )}
        </div>

        {curtas.length === 0 ? (
          <div className="card px-6 py-14 text-center text-[13px] text-ink-faint">
            Sua base está vazia. Escolha o seu nicho acima para começar com um modelo pronto.
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {semTema.length > 0 && (
              <div className="lg:col-span-2">
                <BlocoCard categoria="outros" entradas={semTema} rotulo="Sem bloco ainda" dica="Itens que ainda não foram organizados por tema" />
              </div>
            )}
            {temasAMostrar.map((c) =>
              c.id === "precos" ? (
                <BlocoCard
                  key={c.id}
                  categoria={c.id}
                  entradas={porTema.get(c.id) ?? []}
                  rotulo="Preços (textos antigos)"
                  dica="Preços agora ficam no Catálogo. Estes textos continuam valendo; passe para o Catálogo e apague aqui."
                />
              ) : (
                <BlocoCard key={c.id} categoria={c.id} entradas={porTema.get(c.id) ?? []} horarioAgenda={c.id === "horarios" ? horarioAgenda : undefined} />
              ),
            )}
          </div>
        )}
      </section>

      {arquivosComUrl.length > 0 && (
        <section className="mt-6">
          <p className="mb-2 text-[13px] font-extrabold text-ink-soft">Arquivos enviados</p>
          <div className="flex flex-col gap-2">
            {arquivosComUrl.map((a) => (
              <ArquivoItem
                key={a.id}
                id={a.id}
                nomeArquivo={a.nome_arquivo}
                tamanhoBytes={a.tamanho_bytes}
                status={a.status}
                erro={a.erro}
                entradasGeradas={a.entradas_geradas}
                createdAt={a.created_at}
                urlDownload={a.urlDownload}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

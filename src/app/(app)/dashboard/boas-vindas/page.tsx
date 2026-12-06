import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { urlDaMidia } from "@/lib/midias";
import { carregarImplantacao, type Bloco, type BlocoId, type Etapa, type Implantacao } from "@/lib/implantacao";
import { linkBloco } from "@/lib/implantacao-link";
import { resumoHorario } from "@/lib/horario";
import AbrirIvva from "@/components/abrir-ivva";
import { CapaEscolha } from "./escolha-tipo";
import CorpoBloco from "./blocos/corpo";

export const dynamic = "force-dynamic";

const IDS = new Set<string>(["tipo", "diag", "horario", "catalogo", "equipe", "vendas", "persona", "regras", "base", "testar", "avisos", "whats"]);

function Anel({ pct, tamanho = 74 }: { pct: number; tamanho?: number }) {
  return (
    <span className="ip-anel" style={{ "--p": pct, "--t": `${tamanho}px`, width: tamanho, height: tamanho } as React.CSSProperties} role="img" aria-label={`${pct}% feito`}>
      <b>{pct}%</b>
    </span>
  );
}

/** Os 4 cartões do caminho: o visual dos "5 passos" de antes, agora contando a implantação. */
function Cartoes({ imp, vitrine, negocio }: { imp: Implantacao; vitrine: { id: string; nome: string; foto: string | null }[]; negocio: string }) {
  const { etapas, atual } = imp;
  const nomeTipo = { servicos: "Serviços", produtos: "Produtos", ambos: "Serviços e produtos" }[imp.tipo] ?? "Tipo";
  const pctBase = Math.round((imp.guia.passos.filter((p) => p.feito).length / Math.max(1, imp.guia.passos.length)) * 100);
  const sabado = imp.horarios?.["6"];
  const assistente = imp.nomeAssistente ?? "Robô";
  const textos: Record<number, string> = {
    1: imp.tipoEscolhido ? `Você escolheu: ${nomeTipo}. Todo o sistema já se adaptou.` : "Serviços, produtos ou os dois. Todo o sistema se adapta.",
    2: `${imp.horarios ? "Horário salvo num lugar só." : "Endereço e horário num lugar só."} A Ivva usa isso em tudo.`,
    3: `${imp.itens.comFoto} de ${imp.itens.total} itens com foto. O robô só fala o preço que estiver aqui.`,
    4: `Personalidade, regras e base: ${pctBase}% do que ele precisa saber.`,
    5: "Teste como cliente, avisos no celular e o WhatsApp ligado.",
  };

  function mini(n: number) {
    if (n === 1)
      return (
        <span className="mini-agenda" aria-hidden>
          <i>
            <b>{imp.tipoEscolhido ? nomeTipo : "Tipo"}</b> {imp.tipoEscolhido ? "escolhido ✓" : "a escolher"}
          </i>
          <i>Catálogo, agenda e robô no seu jeito</i>
        </span>
      );
    if (n === 2)
      return (
        <span className="mini-agenda" aria-hidden>
          <i>
            <b>Horário</b> {imp.horarios ? resumoHorario(imp.horarios) : "a definir"}
          </i>
          <i>
            <b>Diagnóstico</b> {imp.diagnostico.enviado ? (imp.diagnostico.prioridade ?? "feito") : "5 perguntas"}
          </i>
        </span>
      );
    if (n === 3)
      return (
        <span className="mini-vitrine" aria-hidden>
          {vitrine.length ? (
            vitrine.map((i, h) =>
              i.foto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i.id} src={i.foto} alt="" style={{ "--h": h } as React.CSSProperties} />
              ) : (
                <i key={i.id} style={{ "--h": h } as React.CSSProperties}>
                  {i.nome.slice(0, 1).toUpperCase()}
                </i>
              ),
            )
          ) : (
            <i style={{ "--h": 1 } as React.CSSProperties}>＋</i>
          )}
        </span>
      );
    if (n === 4)
      return (
        <>
          <span className="ip-mini-chat" aria-hidden>
            <i className="c">Vocês abrem sábado?</i>
            <i className="r">
              <b>{assistente}</b> {sabado ? `Abrimos sim, das ${sabado.abre} às ${sabado.fecha}!` : imp.horarios ? "No sábado estamos fechados." : "Vou confirmar com a equipe…"}
            </i>
          </span>
          <Anel pct={pctBase} tamanho={58} />
        </>
      );
    return (
      <span className={`ip-mini-zap ${imp.whatsappAtivo ? "on" : ""}`} aria-hidden>
        <i>{imp.whatsappAtivo ? "●" : "○"}</i>
        <span>
          <b>{imp.whatsappAtivo ? "Robô atendendo" : "WhatsApp desligado"}</b>
          <small>
            {imp.whatsappAtivo ? negocio : "conecta no fim"} · {imp.testou || imp.whatsappAtivo ? "testado ✓" : "falta testar"} ·{" "}
            {imp.aparelhosComAviso > 0 ? "avisos ✓" : "sem avisos"}
          </small>
        </span>
      </span>
    );
  }

  return (
    <>
      <div className="ip-caminho-topo">
        <h2 className="text-[18px] font-extrabold">Seu caminho</h2>
        <Anel pct={imp.pct} tamanho={84} />
      </div>
      <div className="caminho ip-caminho4">
        {etapas.map((e) => {
          const f = e.blocos.filter((b) => b.feito).length;
          const ok = f === e.blocos.length;
          const agora = atual?.etapa === e.n;
          const prox = e.blocos.find((b) => !b.feito);
          const vai = ok ? "✓ Feita · revisar" : agora && prox ? `Continuar: ${prox.titulo} →` : f ? `${f} de ${e.blocos.length} · continuar →` : "Começar →";
          const alvo = prox ?? e.blocos[0];
          return (
            <Link
              key={e.n}
              href={linkBloco(alvo.k)}
              className={`passo ${e.n <= 3 ? "grande" : ""} ${e.n === 1 ? "p-tipo" : e.n === 2 ? "p-agenda" : e.n === 3 ? "p-catalogo" : ""} ${agora ? "ip-passo-agora" : ""}`}
            >
              <span className="num">{ok ? "✓" : e.n}</span>
              <span className="ip-passo-anel" title={`${f} de ${e.blocos.length} partes feitas`}>
                <Anel pct={Math.round((f / e.blocos.length) * 100)} tamanho={50} />
                <small>{f} de {e.blocos.length}</small>
              </span>
              <span className="ip-passo-etapa">Etapa {e.n} de {etapas.length}</span>
              {mini(e.n)}
              <strong>{e.titulo}</strong>
              <small>{textos[e.n]}</small>
              <span className="ip-passo-barra">
                <i style={{ width: `${Math.round((f / e.blocos.length) * 100)}%` }} />
              </span>
              <span className="vai">{vai}</span>
            </Link>
          );
        })}
      </div>
    </>
  );
}

function CabecaBloco({ b, e, num, aberto }: { b: Bloco; e: Etapa; num: number; aberto: boolean }) {
  return (
    <Link href={aberto ? "/dashboard/boas-vindas?bloco=nenhum#caminho" : linkBloco(b.k)} className="ip-bloco-cab" aria-expanded={aberto}>
      <span className="ip-bnum">{b.feito ? <Check size={13} strokeWidth={3} /> : `${e.n}.${num}`}</span>
      <span className="min-w-0 flex-1">
        <b>{b.titulo}</b>
        <small>{b.feito && !aberto ? b.resumo : b.sobre}</small>
      </span>
      <span className="ip-bloco-dir">{b.feito ? (aberto ? "fechar" : "editar") : aberto ? "" : `~${b.min} min`}</span>
    </Link>
  );
}

export default async function BoasVindasPage({ searchParams }: { searchParams: Promise<{ bloco?: string }> }) {
  const { bloco } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("nome, role, tenants(nome, identidade_assistente)").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  const negocio = perfil.tenants as unknown as { nome: string; identidade_assistente: { nome_assistente?: string } | null } | null;

  const [imp, { data: itens }, { data: fotos }] = await Promise.all([
    carregarImplantacao(supabase),
    supabase.from("products").select("id, nome").eq("ativo", true).neq("tipo", "insumo").order("nome").limit(200),
    supabase.from("midias").select("path, product_id").eq("tipo", "foto").not("product_id", "is", null).limit(500),
  ]);

  const fotoDe = new Map<string, string>();
  for (const f of fotos ?? []) if (!fotoDe.has(f.product_id)) fotoDe.set(f.product_id, urlDaMidia(process.env.NEXT_PUBLIC_SUPABASE_URL!, f.path));
  const vitrine = [...(itens ?? [])]
    .sort((a, b) => Number(fotoDe.has(b.id)) - Number(fotoDe.has(a.id)))
    .slice(0, 4)
    .map((i) => ({ id: i.id, nome: i.nome, foto: fotoDe.get(i.id) ?? null }));

  // Bloco aberto: o pedido no link; sem pedido, o que falta fazer; "nenhum" fecha todos.
  const aberto: BlocoId | null =
    bloco === "nenhum" ? null : bloco && IDS.has(bloco) && imp.blocos.some((b) => b.k === bloco) ? (bloco as BlocoId) : (imp.atual?.k ?? null);
  const proximoDe = (k: BlocoId) => {
    const i = imp.blocos.findIndex((b) => b.k === k);
    return imp.blocos.slice(i + 1).find((b) => !b.feito) ?? imp.blocos.find((b) => !b.feito && b.k !== k) ?? null;
  };
  const assistente = negocio?.identidade_assistente?.nome_assistente || "a Ivva";

  return (
    <div>
      <div id="capa">
        <CapaEscolha
          atual={imp.tipo}
          escolhido={imp.tipoEscolhido}
          negocio={negocio?.nome ?? "Seu negócio"}
          assistente={assistente}
          proximo={(() => {
            const p = proximoDe("tipo");
            return p ? { titulo: p.titulo, href: linkBloco(p.k), etapa: p.etapa } : null;
          })()}
        />
      </div>

      <Cartoes imp={imp} vitrine={vitrine} negocio={negocio?.nome ?? ""} />

      <div id="caminho" className="ip-caminho-cab scroll-mt-20">
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-extrabold">Sua implantação, em 5 etapas</h2>
          <p className="text-[13px] text-ink-soft">
            {imp.pct === 100
              ? "Tudo pronto. O robô está atendendo e você pode voltar aqui para revisar qualquer parte."
              : `Tudo nesta tela, um passo de cada vez. Cada parte abre aqui mesmo; o que já foi feito fecha numa linha. Faltam cerca de ${imp.faltaMin} minutos.`}
          </p>
        </div>
      </div>

      <section className={`ip-pct-destaque ${imp.pct === 100 ? "ok" : ""}`} aria-label="Quanto do cadastro está pronto">
        <Anel pct={imp.pct} tamanho={112} />
        <div className="min-w-0 flex-1">
          <p className="ip-pct-num">
            <b>{imp.pct}%</b> do seu cadastro {imp.pct === 100 ? "concluído" : "pronto"}
          </p>
          <div className="ip-barra grossa">
            <i style={{ width: `${imp.pct}%` }} />
          </div>
          <p className="ip-pct-sub">
            {imp.blocos.filter((b) => b.feito).length} de {imp.blocos.length} partes feitas
            {imp.pct < 100 ? ` · faltam cerca de ${imp.faltaMin} minutos` : ""}
          </p>
          {imp.pct < 100 && (
            <p className="ip-pct-aviso">
              ⚠️ Enquanto o cadastro não chega a 100%, o robô pode não responder direito: ele só sabe o que está cadastrado aqui (horários, preços,
              regras e base de conhecimento).
            </p>
          )}
        </div>
      </section>

      {imp.etapas.map((e) => {
        const feitos = e.blocos.filter((b) => b.feito).length;
        const completa = feitos === e.blocos.length;
        const eAtual = imp.atual?.etapa === e.n;
        return (
          <section key={e.n} className={`ip-etapa ${completa ? "feita" : ""} ${eAtual ? "agora" : ""}`}>
            <header className="ip-etapa-cab">
              <span className="ip-enum">{completa ? <Check size={24} strokeWidth={3} /> : e.n}</span>
              <div className="min-w-0 flex-1">
                <p className="ip-etapa-olho">
                  Etapa {e.n} de {imp.etapas.length}
                </p>
                <h3>{e.titulo}</h3>
                <ul className="ip-etapa-info">
                  <li>
                    <b>Objetivo:</b> {e.objetivo}
                  </li>
                  <li>
                    <b>No sistema:</b> {e.ajusta}
                  </li>
                  <li>
                    <b>Por que importa:</b> {e.importa}
                  </li>
                </ul>
                {eAtual && feitos === 0 && e.n > 1 && (
                  <p className="mt-1 text-[12.5px] font-bold text-teal">
                    ✓ Etapa {e.n - 1} concluída. Agora começa a Etapa {e.n}: esta é a primeira parte.
                  </p>
                )}
              </div>
              {completa ? (
                <span className="ip-tag ok">✓ Feita</span>
              ) : eAtual ? (
                <span className="ip-tag agora">Agora</span>
              ) : (
                <span className="ip-tag">{feitos ? `${feitos} de ${e.blocos.length}` : "Depois"}</span>
              )}
            </header>
            <div className="ip-blocos">
              {e.blocos.map((b, i) => {
                const ab = aberto === b.k;
                const prox = proximoDe(b.k);
                return (
                  <article key={b.k} id={`bloco-${b.k}`} className={`ip-bloco ${b.feito ? "feito" : ""} ${ab ? "aberto" : ""} ${imp.atual?.k === b.k ? "agora" : ""}`}>
                    <CabecaBloco b={b} e={e} num={i + 1} aberto={ab} />
                    {ab && (
                      <div className="ip-bloco-corpo">
                        <Link href={`/ajuda?abrir=${b.video}`} className="ip-video">
                          ▶ Vídeo de ajuda
                        </Link>
                        <p className="ip-etapa-olho mb-2">
                          Etapa {e.n} de {imp.etapas.length} · Parte {i + 1} de {e.blocos.length}
                          {i === 0 && e.n > 1 ? ` · primeira parte desta etapa` : ""}
                        </p>
                        <CorpoBloco
                          bloco={b}
                          imp={imp}
                          depois={prox ? linkBloco(prox.k) : "/dashboard/boas-vindas?bloco=nenhum#caminho"}
                          nome={perfil.nome ?? ""}
                          negocio={negocio?.nome ?? ""}
                        />
                        <div className="ip-avancado flex flex-wrap items-center gap-x-4 gap-y-1">
                          {b.tela && (
                            <span>
                              Precisa de mais?{" "}
                              <Link href={b.tela.href} className="ip-link">
                                Ajustes avançados: abrir {b.tela.nome} →
                              </Link>
                            </span>
                          )}
                          {b.feito && prox && b.k !== "avisos" && (
                            <Link href={linkBloco(prox.k)} className="ip-link sm:ml-auto">
                              Continuar: {prox.titulo} →
                            </Link>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}

      <p className="ip-depois">
        Tudo o que você configura aqui é o mesmo cadastro das telas do menu (Calendário, Catálogo, Meu robô, Canais): salvo num lugar só, nada em
        dobro. O horário se edita aqui ou no Calendário; nas telas do robô ele aparece para leitura, com o link “editar”. Depois da implantação,
        quando quiser: automações do robô (pós-venda, aniversário, lista de espera), campanhas e funil.
      </p>

      <section className="card px-5 py-4">
        <h3 className="text-[15px] font-extrabold">Peça qualquer coisa, em português</h3>
        <p className="text-[13px] text-ink-soft">A Ivva abre telas, explica como usar e mostra o que falta no seu cadastro.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {["Me leva para o funil", "O que falta no meu cadastro?", "Como ensino o robô?", "Onde vejo minhas vendas?"].map((x) => (
            <AbrirIvva key={x} className="rounded-full border border-border bg-surface px-3.5 py-1.5 text-[12.5px] font-bold text-ink-soft hover:border-purple hover:text-purple">
              {x}
            </AbrirIvva>
          ))}
        </div>
      </section>
    </div>
  );
}

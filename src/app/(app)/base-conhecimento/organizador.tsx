"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, FileUp, Wand2 } from "lucide-react";
import { CATEGORIAS } from "@/lib/blocos-conhecimento";
import { MAX_TEXTO_ORGANIZAR, totalDoPlano, type Plano } from "@/lib/organizador-plano";
import { aplicarInformacoes, lerInformacoes, type OpcoesAplicacao, type ResultadoAplicacao } from "./organizar-actions";
import { paresDoPlano, type DadosAtuais, type Par } from "@/lib/duplicados";
import { carregarParaAuditoria } from "./auditoria-actions";
import { conjuntoDispensados, dispensar } from "./dispensados";
import PopupDuplicados, { type Decisao } from "./popup-duplicados";
import { CHAVE_TEXTO_COLADO, EVENTO_ORGANIZAR, type PedidoOrganizar } from "./evento-organizar";

const DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const CAMPO = "w-full rounded-[8px] border border-border bg-surface px-2.5 py-1.5 text-[12.5px]";

type Props = {
  /** Quando é a resposta a uma dica da Ivva. */
  pergunta?: string;
  placeholder?: string;
  linhas?: number;
  permitirArquivo?: boolean;
  /** Só a caixa principal recebe textos colados em outros campos da tela. */
  principal?: boolean;
};

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">{titulo}</p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

function Linha({ marcado, aoMarcar, children }: { marcado: boolean; aoMarcar: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <input type="checkbox" checked={marcado} onChange={aoMarcar} className="mt-2 accent-[var(--purple)]" aria-label="Incluir" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Cole tudo (ou envie o arquivo): a Ivva separa por assunto, o dono revisa e cadastra de uma vez. */
export default function Organizador({ pergunta, placeholder, linhas = 6, permitirArquivo = true, principal = false }: Props) {
  const [texto, setTexto] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [plano, setPlano] = useState<Plano | null>(null);
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoAplicacao | null>(null);
  const [ids, setIds] = useState<{ arquivoId: string | null; substituirId: string | null }>({ arquivoId: null, substituirId: null });
  const [lendo, iniciarLeitura] = useTransition();
  const [salvando, iniciarSalvar] = useTransition();
  const [revisao, setRevisao] = useState<{ pares: Par[]; plano: Plano; atuais: DadosAtuais; substituirId: string | null } | null>(null);
  // O texto corrido que está sendo organizado: vale também se a leitura for repetida pelo botão.
  const origem = useRef<PedidoOrganizar | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const seletor = useRef<HTMLInputElement>(null);

  function ler(conteudo: string, anexo: File | null, substituirId: string | null) {
    setErro(null);
    setAviso(null);
    setResultado(null);
    setPlano(null);
    iniciarLeitura(async () => {
      const fd = new FormData();
      fd.set("texto", conteudo);
      if (pergunta) fd.set("pergunta", pergunta);
      if (anexo) fd.set("arquivo", anexo);
      try {
        const r = await lerInformacoes(fd);
        setErro(r.erro);
        setAviso(r.aviso);
        setPlano(r.plano);
        setFora(new Set());
        setIds({ arquivoId: r.arquivoId, substituirId });
      } catch {
        setErro("A leitura demorou demais ou falhou. Seu texto continua aí: tente de novo, em partes menores se for muito grande.");
      }
    });
  }

  useEffect(() => {
    if (!principal) return;
    function receber(e: Event) {
      const { texto: colado, substituirId } = (e as CustomEvent<PedidoOrganizar>).detail;
      origem.current = substituirId ? { texto: colado, substituirId } : null;
      setTexto(colado);
      setArquivo(null);
      caixa.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      ler(colado, null, substituirId ?? null);
    }
    window.addEventListener(EVENTO_ORGANIZAR, receber);
    const deOutraAba = sessionStorage.getItem(CHAVE_TEXTO_COLADO);
    if (deOutraAba) {
      sessionStorage.removeItem(CHAVE_TEXTO_COLADO);
      receber(new CustomEvent<PedidoOrganizar>(EVENTO_ORGANIZAR, { detail: { texto: deOutraAba } }));
    }
    return () => window.removeEventListener(EVENTO_ORGANIZAR, receber);
    // `ler` só usa setters estáveis e a pergunta, que não muda na caixa principal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [principal]);

  const incluir = (k: string) => !fora.has(k);
  const alternar = (k: string) =>
    setFora((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(k)) novo.add(k);
      return novo;
    });
  const editar = (muda: (p: Plano) => void) =>
    setPlano((atual) => {
      if (!atual) return atual;
      const copia = structuredClone(atual);
      muda(copia);
      return copia;
    });

  function cadastrar() {
    if (!plano) return;
    const a = plano.assistente;
    const aprovado: Plano = {
      assistente: {
        nome: incluir("nome") ? a.nome : "",
        tom: incluir("tom") ? a.tom : "",
        horarioHumano: incluir("humano") ? a.horarioHumano : "",
        antecedenciaHoras: incluir("antecedencia") ? a.antecedenciaHoras : null,
      },
      regras: plano.regras.filter((_, i) => incluir(`r${i}`)),
      horarios: incluir("horarios") ? plano.horarios : [],
      itens: plano.itens.filter((_, i) => incluir(`i${i}`)),
      equipe: plano.equipe.filter((_, i) => incluir(`e${i}`)),
      fatos: plano.fatos.filter((_, i) => incluir(`f${i}`)),
      naoPreenchido: plano.naoPreenchido,
    };
    // Item sem preço vira informação da base; aqui já entra na auditoria como as outras.
    aprovado.fatos = [
      ...aprovado.fatos,
      ...aprovado.itens
        .filter((i) => i.preco === null)
        .map((i) => ({ categoria: "servicos" as const, texto: `${i.tipo === "servico" ? "Serviço oferecido" : "Produto oferecido"}: ${i.nome}.` })),
    ];
    aprovado.itens = aprovado.itens.filter((i) => i.preco !== null);
    // Se a leitura parou no meio, o texto original continua guardado na base.
    const substituirId = aviso ? null : ids.substituirId;
    setErro(null);
    iniciarSalvar(async () => {
      try {
        const lido = await carregarParaAuditoria();
        const atuais = { ...lido, base: lido.base.filter((e) => e.id !== ids.substituirId) };
        const diferentes = conjuntoDispensados();
        const pares = paresDoPlano(aprovado, atuais).filter((p) => !diferentes.has(p.id));
        if (pares.length) setRevisao({ pares, plano: aprovado, atuais, substituirId });
        else await salvar(aprovado, { substituirId });
      } catch {
        setErro("Não consegui salvar agora. Sua revisão continua na tela: tente de novo.");
      }
    });
  }

  async function salvar(aprovado: Plano, extras: Omit<OpcoesAplicacao, "arquivoId">) {
    const r = await aplicarInformacoes(aprovado, { arquivoId: ids.arquivoId, ...extras });
    setResultado(r);
    setRevisao(null);
    if (r.problemas.length === 0) {
      origem.current = null;
      setPlano(null);
      setTexto("");
      setArquivo(null);
      if (seletor.current) seletor.current.value = "";
    }
  }

  function concluirAuditoria(d: Decisao) {
    if (!revisao) return;
    const { plano: p, substituirId } = revisao;
    const chaves = [...d.retirados];
    const comPrefixo = (prefixo: string) => chaves.filter((c) => c.startsWith(prefixo)).map((c) => c.slice(prefixo.length));
    // Preço: só muda quando o dono escolheu o novo (o antigo foi "retirado").
    const precos = revisao.pares
      .filter((par) => par.a.grupo === "preco" && d.retirados.has(par.a.chave))
      .map((par) => ({ id: par.a.chave.slice(2), preco: p.itens[Number(par.b.chave.slice(3))].preco ?? 0 }));
    const final: Plano = {
      ...p,
      fatos: p.fatos.filter((_, i) => !d.retirados.has(`nf:${i}`)),
      regras: p.regras.filter((_, i) => !d.retirados.has(`nr:${i}`)),
    };
    dispensar(d.diferentes);
    iniciarSalvar(async () => {
      try {
        await salvar(final, { substituirId, retirarIds: comPrefixo("b:"), retirarRegras: comPrefixo("r:"), precos });
      } catch {
        setRevisao(null);
        setErro("Não consegui salvar agora. Sua revisão continua na tela: tente de novo.");
      }
    });
  }

  const a = plano?.assistente;
  const pessoais: [string, string, string, ((p: Plano, v: string) => void) | null][] = a
    ? ([
        ["nome", "Nome de quem atende", a.nome, (p, v) => void (p.assistente.nome = v)],
        ["tom", "Tom de voz", a.tom, (p, v) => void (p.assistente.tom = v)],
        ["humano", "Atendimento humano", a.horarioHumano, (p, v) => void (p.assistente.horarioHumano = v)],
        ["antecedencia", "Antecedência mínima (horas)", a.antecedenciaHoras === null ? "" : String(a.antecedenciaHoras), null],
      ] as [string, string, string, ((p: Plano, v: string) => void) | null][]).filter(([, , valor]) => valor !== "")
    : [];

  return (
    <div ref={caixa} className="scroll-mt-24">
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={linhas}
        placeholder={placeholder ?? "Cole aqui tudo sobre o seu negócio, do jeito que estiver: horários, serviços, produtos, preços, regras de atendimento, formas de pagamento…"}
        className="textarea"
        aria-label={pergunta ?? "Informações do negócio"}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => {
            const o = origem.current;
            ler(texto, arquivo, o && texto.includes(o.texto.trim()) ? (o.substituirId ?? null) : null);
          }} disabled={lendo || salvando || (!texto.trim() && !arquivo)} className={`btn btn-primary btn-md ${lendo ? "btn-loading" : ""}`}>
          <Wand2 size={15} /> {lendo ? "Lendo e separando…" : pergunta ? "Enviar resposta" : "Organizar com a Ivva"}
        </button>
        {permitirArquivo && (
          <label className="btn btn-secondary btn-md cursor-pointer !mb-0">
            <FileUp size={15} />
            <span className="max-w-[220px] truncate">{arquivo?.name ?? "Enviar arquivo"}</span>
            <input ref={seletor} type="file" className="hidden" accept=".pdf,.docx,.txt,.csv,.md" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </label>
        )}
        {texto.length > MAX_TEXTO_ORGANIZAR * 0.8 && (
          <span className="text-[11.5px] text-ink-faint">
            {texto.length.toLocaleString("pt-BR")} de {MAX_TEXTO_ORGANIZAR.toLocaleString("pt-BR")} caracteres
          </span>
        )}
      </div>
      {lendo && <p className="mt-2 text-[12.5px] text-ink-soft" role="status">Pode levar até um minuto em textos grandes.</p>}
      {erro && <p role="alert" className="mt-3 text-[12.5px] font-semibold text-coral">{erro}</p>}
      {aviso && <p className="mt-3 text-[12.5px] font-semibold text-amber">{aviso}</p>}

      {plano && totalDoPlano(plano) > 0 && (
        <div className="mt-4 flex flex-col gap-4 rounded-[12px] border border-purple/25 bg-purple/5 px-4 py-4">
          <p className="text-[13.5px] font-extrabold text-purple">Entendi assim. Confira, ajuste o que quiser e cadastre tudo de uma vez.</p>

          {pessoais.length > 0 && (
            <Secao titulo="Personalidade do atendimento">
              {pessoais.map(([k, rotulo, valor, muda]) => (
                <Linha key={k} marcado={incluir(k)} aoMarcar={() => alternar(k)}>
                  <label className="!mb-0.5 text-[11.5px]">{rotulo}</label>
                  <input value={valor} readOnly={!muda} onChange={(e) => muda && editar((p) => muda(p, e.target.value))} className={CAMPO} />
                </Linha>
              ))}
            </Secao>
          )}

          {plano.regras.length > 0 && (
            <Secao titulo={`Regras do robô (${plano.regras.length})`}>
              {plano.regras.map((r, i) => (
                <Linha key={i} marcado={incluir(`r${i}`)} aoMarcar={() => alternar(`r${i}`)}>
                  <textarea rows={2} value={r} onChange={(e) => editar((p) => void (p.regras[i] = e.target.value))} className={`${CAMPO} resize-none`} aria-label="Regra" />
                </Linha>
              ))}
            </Secao>
          )}

          {plano.horarios.length > 0 && (
            <Secao titulo="Horário de funcionamento">
              <Linha marcado={incluir("horarios")} aoMarcar={() => alternar("horarios")}>
                <p className="text-[13px]">{plano.horarios.map((h) => `${DIAS[h.dia - 1]} ${h.abre} às ${h.fecha}`).join(" · ")}</p>
                <p className="mt-0.5 text-[11.5px] text-ink-faint">Dias não listados ficam como fechados. Substitui o horário atual da agenda.</p>
              </Linha>
            </Secao>
          )}

          {plano.itens.length > 0 && (
            <Secao titulo={`Serviços e produtos (${plano.itens.length})`}>
              {plano.itens.map((item, i) => (
                <Linha key={i} marcado={incluir(`i${i}`)} aoMarcar={() => alternar(`i${i}`)}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={item.nome} onChange={(e) => editar((p) => void (p.itens[i].nome = e.target.value))} className={`${CAMPO} !w-auto min-w-[180px] flex-1`} aria-label="Nome" />
                    <span className="text-[11.5px] font-semibold text-ink-soft">{item.tipo === "servico" ? "Serviço" : "Produto"}{item.duracao ? ` · ${item.duracao} min` : ""}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.preco ?? ""}
                      placeholder="sem preço"
                      onChange={(e) => editar((p) => void (p.itens[i].preco = e.target.value ? Number(e.target.value) : null))}
                      className={`${CAMPO} !w-[110px]`}
                      aria-label="Preço em reais"
                    />
                  </div>
                </Linha>
              ))}
              {plano.itens.some((i) => i.preco === null) && (
                <p className="text-[11.5px] text-ink-faint">Com preço vai para o Catálogo. Sem preço fica na base de conhecimento, para o robô não informar valor errado.</p>
              )}
            </Secao>
          )}

          {plano.equipe.length > 0 && (
            <Secao titulo="Quem atende com hora marcada">
              {plano.equipe.map((n, i) => (
                <Linha key={i} marcado={incluir(`e${i}`)} aoMarcar={() => alternar(`e${i}`)}>
                  <input value={n} onChange={(e) => editar((p) => void (p.equipe[i] = e.target.value))} className={CAMPO} aria-label="Nome" />
                </Linha>
              ))}
            </Secao>
          )}

          {CATEGORIAS.filter((c) => plano.fatos.some((f) => f.categoria === c.id)).map((c) => (
            <Secao key={c.id} titulo={`Base de conhecimento · ${c.label}`}>
              {plano.fatos.map((f, i) =>
                f.categoria !== c.id ? null : (
                  <Linha key={i} marcado={incluir(`f${i}`)} aoMarcar={() => alternar(`f${i}`)}>
                    <textarea rows={2} value={f.texto} onChange={(e) => editar((p) => void (p.fatos[i].texto = e.target.value))} className={`${CAMPO} resize-none`} aria-label="Informação" />
                  </Linha>
                ),
              )}
            </Secao>
          ))}

          {ids.substituirId && !aviso && (
            <p className="text-[12px] font-semibold text-ink-soft">
              Ao cadastrar, o texto corrido sai da base. O que você desmarcar não entra no robô; uma cópia do texto fica em Arquivos enviados.
            </p>
          )}
          <button type="button" onClick={cadastrar} disabled={salvando} className={`btn btn-primary btn-md self-start ${salvando ? "btn-loading" : ""}`}>
            {salvando ? "Cadastrando…" : "Cadastrar tudo"}
          </button>
        </div>
      )}

      {revisao && (
        <PopupDuplicados pares={revisao.pares} confirmar="Confirmar e cadastrar" aoConfirmar={concluirAuditoria} aoFechar={() => setRevisao(null)} salvando={salvando} />
      )}

      {plano && plano.naoPreenchido.length > 0 && (
        <div className="mt-3 rounded-[10px] border border-amber/40 bg-amber/5 px-3.5 py-2.5 text-[12.5px]">
          <p className="font-bold text-amber">Estes campos vieram em branco e não foram cadastrados:</p>
          <p className="text-ink-soft">{plano.naoPreenchido.join(" · ")}</p>
        </div>
      )}

      {resultado && (
        <div role="status" className="mt-3 rounded-[10px] border border-teal/30 bg-teal/5 px-3.5 py-3 text-[12.5px]">
          {resultado.feitos.length > 0 && (
            <>
              <p className="flex items-center gap-1.5 font-extrabold text-teal">
                <CheckCircle2 size={15} /> Parabéns! Já cadastrei:
              </p>
              <p className="mt-1 text-ink-soft">{resultado.feitos.join(" · ")}</p>
            </>
          )}
          {resultado.feitos.length === 0 && resultado.problemas.length === 0 && <p className="font-semibold text-ink-soft">Essas informações já estavam cadastradas.</p>}
          {resultado.problemas.map((p) => (
            <p key={p} className="mt-1 font-semibold text-coral">{p}</p>
          ))}
        </div>
      )}
    </div>
  );
}

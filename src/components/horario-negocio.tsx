"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { DIAS_SEMANA, HORAS, horarioPadrao, resumoHorario, type HorariosSemana } from "@/lib/horario";
import { salvarHorarioNegocio } from "@/app/(app)/calendario/actions";

const ATALHOS: [number[], string][] = [
  [[1, 2, 3, 4, 5], "Seg a Sex"],
  [[1, 2, 3, 4, 5, 6], "Seg a Sáb"],
  [[1, 2, 3, 4, 5, 6, 7], "Todos os dias"],
];

function SelHora({ valor, rotulo, mudar }: { valor: string; rotulo: string; mudar: (v: string) => void }) {
  return (
    <select className="input hn-hora" aria-label={rotulo} value={valor} onChange={(e) => mudar(e.target.value)}>
      {!HORAS.includes(valor) && <option value={valor}>{valor}</option>}
      {HORAS.map((h) => (
        <option key={h} value={h}>
          {h}
        </option>
      ))}
    </select>
  );
}

/**
 * Endereço e horário do negócio, em poucas linhas: os dias em pílulas, um "das … às …" para os dias marcados
 * e, se precisar, um dia com horário diferente. É o único lugar do horário: agenda, robô e Ivva leem daqui.
 */
export default function HorarioNegocio({
  inicial,
  salvo,
  endereco: enderecoInicial = "",
  cidade: cidadeInicial = "",
  enderecoNaBase = false,
  depoisDeSalvar,
}: {
  inicial: HorariosSemana;
  /** já existe horário salvo (senão, o inicial é só sugestão) */
  salvo: boolean;
  endereco?: string;
  cidade?: string;
  /** a base de conhecimento já fala do endereço em outro texto */
  enderecoNaBase?: boolean;
  /** para onde ir depois de salvar (na implantação, o próximo passo) */
  depoisDeSalvar?: string;
}) {
  const router = useRouter();
  const [semana, setSemana] = useState<HorariosSemana>(inicial);
  const [extras, setExtras] = useState<number[]>([]);
  const [escolhendo, setEscolhendo] = useState(false);
  const [endereco, setEndereco] = useState(enderecoInicial);
  const [cidade, setCidade] = useState(cidadeInicial);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const [ultimo, setUltimo] = useState(inicial["1"] ?? horarioPadrao(inicial));

  // O "das … às …" principal vem dos dias de semana (sábado e domingo têm linha própria).
  const uteis = Object.fromEntries(Object.entries(semana).filter(([k]) => Number(k) <= 5));
  const pad = Object.keys(uteis).length ? horarioPadrao(uteis) : Object.keys(semana).length ? horarioPadrao(semana) : ultimo;
  const ehPad = (n: number) => semana[String(n)]?.abre === pad.abre && semana[String(n)]?.fecha === pad.fecha;
  const abertos = DIAS_SEMANA.filter(([n]) => semana[String(n)]);
  const diferentes = abertos.filter(([n]) => n <= 5 && (!ehPad(n) || extras.includes(n)));
  const livres = abertos.filter(([n]) => n <= 5 && !diferentes.some(([x]) => x === n));
  const modoFim = (n: number): "fechado" | "igual" | "outro" => (!semana[String(n)] ? "fechado" : ehPad(n) && !extras.includes(n) ? "igual" : "outro");
  const mudarFim = (n: number, m: "fechado" | "igual" | "outro") => {
    const s = { ...semana };
    if (m === "fechado") delete s[String(n)];
    else if (m === "igual") s[String(n)] = { ...pad };
    else s[String(n)] = semana[String(n)] && !ehPad(n) ? semana[String(n)] : { abre: pad.abre, fecha: n === 6 ? "13:00" : pad.fecha };
    setExtras(m === "outro" ? [...extras.filter((x) => x !== n), n] : extras.filter((x) => x !== n));
    mudar(s);
  };
  const marcados = abertos.map(([n]) => n).join(",");

  const mudar = (s: HorariosSemana) => {
    setSemana(s);
    setAviso(null);
  };
  const alternarDia = (n: number) => {
    const s = { ...semana };
    if (s[String(n)]) {
      delete s[String(n)];
      setExtras(extras.filter((x) => x !== n));
    } else s[String(n)] = { ...pad };
    mudar(s);
  };
  const atalho = (dias: number[]) => {
    mudar(Object.fromEntries(dias.map((d) => [String(d), { ...pad }])));
    setExtras([]);
    setEscolhendo(false);
  };
  const mudarPadrao = (campo: "abre" | "fecha", v: string) => {
    const novo = { ...pad, [campo]: v };
    setUltimo(novo);
    const s = { ...semana };
    for (const [n] of abertos) if (ehPad(n) && !extras.includes(n)) s[String(n)] = { ...novo };
    mudar(s);
  };
  const mudarDia = (n: number, campo: "abre" | "fecha", v: string) => mudar({ ...semana, [String(n)]: { ...semana[String(n)], [campo]: v } });
  const tirar = (n: number) => {
    setExtras(extras.filter((x) => x !== n));
    mudar({ ...semana, [String(n)]: { ...pad } });
  };

  function salvar() {
    setAviso(null);
    iniciar(async () => {
      const erro = await salvarHorarioNegocio({ semana, endereco, cidade });
      if (erro) return setAviso({ ok: false, texto: erro });
      setExtras([]);
      setAviso({ ok: true, texto: "Salvo. Agenda, robô e Ivva já usam este horário." });
      if (depoisDeSalvar) router.push(depoisDeSalvar);
      else router.refresh();
    });
  }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="hn-endereco" className="!mb-1">
            Endereço
          </label>
          <input
            id="hn-endereco"
            className="input"
            value={endereco}
            maxLength={300}
            onChange={(e) => setEndereco(e.target.value)}
            placeholder={enderecoNaBase ? "Já está na sua base. Escreva aqui para trocar." : "Rua, número, bairro"}
          />
          <p className="mt-1 text-[11.5px] text-ink-faint">O robô manda para quem pergunta onde fica. Se atende só online, escreva isso.</p>
        </div>
        <div>
          <label htmlFor="hn-cidade" className="!mb-1">
            Cidade
          </label>
          <input id="hn-cidade" className="input" value={cidade} maxLength={120} onChange={(e) => setCidade(e.target.value)} placeholder="Ex.: Belo Horizonte/MG" />
        </div>
      </div>

      <div className="mt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[13.5px] font-extrabold">Horário de funcionamento</p>
          <p className="text-[11.5px] text-ink-faint">O único lugar do horário: agenda, robô e Ivva leem daqui.</p>
        </div>
        <div className="hn-caixa">
          <div className="hn-linha">
            <span className="hn-rot">Dias</span>
            <div className="hn-dias" role="group" aria-label="Dias em que abre">
              {DIAS_SEMANA.map(([n, nome]) => (
                <button key={n} type="button" className="hn-dia" aria-pressed={Boolean(semana[String(n)])} title={nome} onClick={() => alternarDia(n)}>
                  {nome.slice(0, 3)}
                </button>
              ))}
            </div>
            <div className="hn-atalhos">
              {ATALHOS.map(([dias, t]) => (
                <button key={t} type="button" aria-pressed={marcados === dias.join(",")} onClick={() => atalho(dias)}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          {abertos.length > 0 ? (
            <>
              <div className="hn-linha">
                <span className="hn-rot">Horário</span>
                <span className="hn-faixa">
                  das <SelHora valor={pad.abre} rotulo="Abre às" mudar={(v) => mudarPadrao("abre", v)} /> às{" "}
                  <SelHora valor={pad.fecha} rotulo="Fecha às" mudar={(v) => mudarPadrao("fecha", v)} />
                </span>
                <span className="text-[12px] text-ink-faint">de segunda a sexta{diferentes.length > 0 ? " (nos outros dias)" : ""}</span>
              </div>
              {diferentes.map(([n, nome]) => (
                <div key={n} className="hn-linha hn-dif">
                  <span className="hn-rot">{nome}</span>
                  <span className="hn-faixa">
                    das <SelHora valor={semana[String(n)].abre} rotulo={`${nome}: abre às`} mudar={(v) => mudarDia(n, "abre", v)} /> às{" "}
                    <SelHora valor={semana[String(n)].fecha} rotulo={`${nome}: fecha às`} mudar={(v) => mudarDia(n, "fecha", v)} />
                  </span>
                  <button type="button" className="hn-x" aria-label={`${nome} volta ao horário dos outros dias`} onClick={() => tirar(n)}>
                    <X size={15} />
                  </button>
                </div>
              ))}
              {([6, 7] as const).map((n) => {
                const nome = n === 6 ? "Sábado" : "Domingo";
                const m = modoFim(n);
                return (
                  <div key={n} className="hn-linha hn-fim">
                    <span className="hn-rot">{nome}</span>
                    <div className="hn-seg" role="radiogroup" aria-label={`${nome}: horário`}>
                      {(
                        [
                          ["fechado", "Fechado"],
                          ["igual", "Igual aos outros dias"],
                          ["outro", "Outro horário"],
                        ] as const
                      ).map(([k, t]) => (
                        <button key={k} type="button" role="radio" aria-checked={m === k} onClick={() => mudarFim(n, k)}>
                          {t}
                        </button>
                      ))}
                    </div>
                    {m === "outro" && (
                      <span className="hn-faixa">
                        das <SelHora valor={semana[String(n)].abre} rotulo={`${nome}: abre às`} mudar={(v) => mudarDia(n, "abre", v)} /> às{" "}
                        <SelHora valor={semana[String(n)].fecha} rotulo={`${nome}: fecha às`} mudar={(v) => mudarDia(n, "fecha", v)} />
                      </span>
                    )}
                  </div>
                );
              })}
              {livres.length > 1 &&
                (escolhendo ? (
                  <div className="hn-linha">
                    <span className="hn-rot">Qual dia?</span>
                    <div className="hn-dias">
                      {livres.map(([n, nome]) => (
                        <button
                          key={n}
                          type="button"
                          className="hn-dia"
                          onClick={() => {
                            setExtras([...extras, n]);
                            setEscolhendo(false);
                          }}
                        >
                          {nome.slice(0, 3)}
                        </button>
                      ))}
                    </div>
                    <button type="button" className="text-[12.5px] font-bold text-purple" onClick={() => setEscolhendo(false)}>
                      cancelar
                    </button>
                  </div>
                ) : (
                  <button type="button" className="hn-mais" onClick={() => setEscolhendo(true)}>
                    + Um dia da semana com horário diferente
                  </button>
                ))}
            </>
          ) : (
            <p className="text-[12.5px] text-ink-faint">Marque pelo menos um dia.</p>
          )}
        </div>
        <p className="mt-2 text-[12.5px] text-ink-soft">
          O cliente vai ler: <b>{resumoHorario(semana)}</b>
          {!salvo && <span className="text-ink-faint"> · sugestão, ainda não salvo</span>}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={salvando} onClick={salvar} className={`btn btn-primary btn-md ${salvando ? "btn-loading" : ""}`}>
          Salvar endereço e horário
        </button>
        {aviso && (
          <span role={aviso.ok ? "status" : "alert"} className={`text-[12.5px] font-semibold ${aviso.ok ? "text-teal" : "text-coral"}`}>
            {aviso.texto}
          </span>
        )}
      </div>
    </div>
  );
}

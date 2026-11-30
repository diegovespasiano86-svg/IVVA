// Gráficos em SVG do painel gerencial (sem biblioteca externa).
import type { CSSProperties, ReactNode } from "react";
import { AJUDA, aj } from "./ajuda";

export const cor = (c: string) => ({ "--c": `var(${c})` }) as CSSProperties;

export function Box({ w = "", t, children }: { w?: string; t: string; children: ReactNode }) {
  // Títulos com complemento (ex.: um percentual entre parênteses) usam a explicação do começo do nome.
  const texto = AJUDA[t] ?? AJUDA[t.split(" (compensa")[0]];
  return (
    <section className={`box ${w}`}>
      <h2 {...aj(t, texto)}>{t}</h2>
      {children}
    </section>
  );
}

export function Kpis({ itens }: { itens: [string, ReactNode, string?, string?][] }) {
  return (
    <div className="kpis">
      {itens.map(([titulo, valor, nota, c]) => (
        <div className="k" key={titulo} style={cor(c ?? "--cyan")} {...aj(titulo)}>
          <span className="t">{titulo}</span>
          <div className="n">{valor}</div>
          <small>{nota}</small>
        </div>
      ))}
    </div>
  );
}

export function Anel({ p, rotulo, c = "--cyan", texto, ajuda }: { p: number | null; rotulo: string; c?: string; texto?: string; ajuda?: string }) {
  const v = Math.min(100, p ?? 0);
  const t = texto ?? (p === null ? "—" : `${p}%`);
  return (
    <div {...aj(rotulo, ajuda ?? AJUDA[rotulo])}>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${rotulo}: ${t}`}>
        <circle cx="50" cy="50" r="40" fill="none" stroke="var(--panel2)" strokeWidth="10" />
        <circle cx="50" cy="50" r="40" fill="none" stroke={`var(${c})`} strokeWidth="10" strokeLinecap={v ? "round" : "butt"} strokeDasharray={`${v * 2.513} 251.3`} transform="rotate(-90 50 50)" />
        <text className="b" x="50" y="58" textAnchor="middle">{t}</text>
      </svg>
      {rotulo}
    </div>
  );
}

export function Barras({ itens }: { itens: { rotulo: ReactNode; chave: string; v: number; texto?: string; c?: string; ajuda?: string }[] }) {
  const max = Math.max(1, ...itens.map((i) => i.v));
  if (!itens.length) return <p className="vazio">Ainda sem dados.</p>;
  return (
    <>
      {itens.map((i) => (
        <div className="row" key={i.chave} style={cor(i.c ?? "--tl")} {...aj(i.chave, i.ajuda ?? AJUDA[i.chave])}>
          <span>{i.rotulo}</span>
          <span className="v">{i.texto ?? i.v}</span>
          <div className="m"><i style={{ width: `${(i.v / max) * 100}%` }} /></div>
        </div>
      ))}
    </>
  );
}

export type Serie = { nome: string; c: string; v: number[]; tracejada?: boolean };

export function Linhas({ series, rotulos }: { series: Serie[]; rotulos: string[] }) {
  const W = 720, H = 230;
  const bruto = Math.max(0, ...series.flatMap((s) => s.v));
  const max = bruto <= 4 ? 4 : Math.ceil(bruto / 20) * 20;
  const n = Math.max(2, rotulos.length);
  const x = (i: number) => 46 + i * ((W - 62) / (n - 1));
  const y = (v: number) => H - 24 - (v / max) * (H - 38);
  const passo = Math.ceil(rotulos.length / 15);
  return (
    <>
      <svg viewBox={`0 0 ${W + 10} ${H}`} role="img" aria-label={`Gráfico de linhas: ${series.map((s) => s.nome).join(", ")}`}>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line x1="42" x2={W} y1={y((max * i) / 4)} y2={y((max * i) / 4)} stroke="var(--line)" strokeDasharray="4 4" />
            <text x="36" y={y((max * i) / 4) + 4} textAnchor="end">{Math.round((max * i) / 4)}</text>
          </g>
        ))}
        {series.map((s) => {
          const pts = s.v.map((v, i) => `${x(i)},${y(v)}`).join(" ");
          return (
            <g key={s.nome}>
              {!s.tracejada && <polygon points={`${x(0)},${y(0)} ${pts} ${x(s.v.length - 1)},${y(0)}`} fill={`var(${s.c})`} opacity=".14" />}
              <polyline points={pts} fill="none" stroke={`var(${s.c})`} strokeWidth="2.5" strokeDasharray={s.tracejada ? "7 6" : undefined} />
              {!s.tracejada && s.v.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="2.8" fill={`var(${s.c})`}><title>{`${s.nome} · ${rotulos[i]}: ${Number.isInteger(v) ? v : v.toFixed(2)}`}</title></circle>)}
            </g>
          );
        })}
        {rotulos.map((r, i) => (i % passo === 0 ? <text key={i} x={x(i)} y={H - 6} textAnchor="middle">{r}</text> : null))}
      </svg>
      <div className="leg">
        {series.map((s) => <span key={s.nome}><i style={{ background: `var(${s.c})` }} />{s.nome}</span>)}
      </div>
    </>
  );
}

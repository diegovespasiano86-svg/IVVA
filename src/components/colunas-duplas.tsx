/** Colunas em pares (ex.: entradas e saídas), com entrada animada. Funciona em página de servidor. */
export default function ColunasDuplas({ dados, formato, nomes, altura = 130 }: {
  dados: { rotulo: string; a: number; b: number }[];
  formato: (n: number) => string;
  nomes: [string, string];
  altura?: number;
}) {
  const maior = Math.max(1, ...dados.flatMap((d) => [d.a, d.b]));
  const barra = (v: number, nome: string, cor: string, i: number) => (
    <span
      title={`${nome}: ${formato(v)}`}
      className={`chart-grow-y w-full max-w-[26px] rounded-t-md ${cor}`}
      style={{ height: `${v > 0 ? Math.max(4, (v / maior) * altura) : 2}px`, animationDelay: `${i * 60}ms` }}
    />
  );
  return (
    <div role="img" aria-label={dados.map((d) => `${d.rotulo}: ${nomes[0]} ${formato(d.a)}, ${nomes[1]} ${formato(d.b)}`).join("; ")}>
      <div className="mb-2 flex gap-4 text-[12px] font-semibold text-ink-soft">
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#8b7fe8]" />{nomes[0]}</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#ff6b5b]" />{nomes[1]}</span>
      </div>
      <div className="flex items-end gap-2">
        {dados.map((d, i) => (
          <div key={d.rotulo + i} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="truncate text-[10.5px] font-bold tabular-nums">{formato(d.a)}</span>
            <div className="flex w-full items-end justify-center gap-1">
              {barra(d.a, nomes[0], "bg-gradient-to-t from-[#2fbf9f] to-[#8b7fe8]", i)}
              {barra(d.b, nomes[1], "bg-gradient-to-t from-[#ff6b5b] to-[#ffb4a8]", i)}
            </div>
            <span className="truncate text-[11px] text-ink-faint">{d.rotulo}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

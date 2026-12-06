import Image from "next/image";

/** Banner principal aprovado no MVP: a Ivva, a frase do dia, atalhos e (opcional) o anel de meta. */
export default function Palco({ olho, titulo, realce, fim, texto, children, anel, variante, numeros, lado }: {
  /** cat = catálogo, ag = agenda: cores próprias e sem a foto da Ivva, como no MVP */
  variante?: "cat" | "ag";
  numeros?: { valor: string | number; rotulo: string }[];
  lado?: React.ReactNode;
  olho: string;
  titulo: string;
  realce?: string;
  /** texto do título depois do realce */
  fim?: string;
  texto: React.ReactNode;
  children?: React.ReactNode;
  anel?: { pct: number; rotulo: string };
}) {
  return (
    <section className={`palco ${variante ? `capa-${variante}` : ""}`}>
      <div className="palco-txt">
        {!variante && (
          <div className="palco-quem">
            <Image src="/ivva/ivva.webp" alt="Ivva" width={96} height={96} priority />
            <span className="palco-pulso" aria-hidden />
          </div>
        )}
        <div>
          <p className="olho">{olho}</p>
          <h1 className="no-accent">
            {titulo}
            {realce && <>{titulo ? " " : ""}<span className="serif">{realce}</span></>}
            {fim && <> {fim}</>}
          </h1>
          <p className="mt-1.5 max-w-[620px] text-[14px] leading-snug text-white/85">{texto}</p>
          {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
        </div>
      </div>
      {lado}
      {numeros && (
        <div className="capa-num">
          {numeros.map((n) => (
            <div key={n.rotulo}><b>{n.valor}</b><span>{n.rotulo}</span></div>
          ))}
        </div>
      )}
      {anel && (
        <div className="palco-anel" style={{ "--p": Math.min(100, Math.max(0, Math.round(anel.pct))) } as React.CSSProperties}>
          <div>
            <b>{Math.round(anel.pct)}%</b>
            <span>{anel.rotulo}</span>
          </div>
        </div>
      )}
    </section>
  );
}

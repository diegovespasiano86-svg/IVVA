/** Cartão de destaque do topo de uma área: promessa, atalhos e três motivos. */
export default function Destaque({ olho, titulo, realce, texto, children, motivos }: {
  olho: string;
  titulo: string;
  realce: string;
  texto: string;
  children?: React.ReactNode;
  motivos?: { icone: string; forte: string; texto: string }[];
}) {
  return (
    <section className="mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-[#16243f] via-[#2b2466] to-[#5b3fa8] text-white shadow-[0_18px_40px_-24px_rgba(43,36,102,0.9)]">
      <div className="px-5 py-5 sm:px-7">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-[#7fe3cc]">{olho}</p>
        <p className="mt-1 text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[26px]">
          {titulo} <span className="font-serif italic text-[#ffb4a8]">{realce}</span>
        </p>
        <p className="mt-1.5 max-w-[640px] text-[13.5px] leading-snug text-white/80">{texto}</p>
        {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
      </div>
      {motivos && (
        <div className="grid gap-px bg-white/10 sm:grid-cols-3">
          {motivos.map((m) => (
            <div key={m.forte} className="flex items-center gap-2.5 bg-black/15 px-5 py-3 text-[12.5px]">
              <span aria-hidden className="text-[18px]">{m.icone}</span>
              <span><b>{m.forte}</b> {m.texto}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export const BOTAO_CLARO = "btn btn-sm keep-light bg-white text-[#2b2466] hover:bg-white/90";
export const BOTAO_VIDRO = "btn btn-sm border border-white/30 bg-white/10 text-white hover:bg-white/20";

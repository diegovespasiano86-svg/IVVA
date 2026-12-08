import { ListChecks, Tag } from "lucide-react";
import { ESTILO_ETIQUETA, type CorEtiqueta } from "@/lib/clientes";
import type { Catalogo, Marcas } from "@/lib/marcadores";

const estiloEtiqueta = (cor: string) => ESTILO_ETIQUETA[cor in ESTILO_ETIQUETA ? (cor as CorEtiqueta) : "cinza"];

/**
 * Linha pequena, em itálico, com as etiquetas e listas do cliente.
 * Mostra até `max` de cada e "+N"; passando o mouse aparece tudo.
 * Usa só <span> para poder ficar dentro de links e botões.
 */
export default function MarcadoresDoCliente({
  catalogo,
  marcas,
  max = 2,
  className = "",
}: {
  catalogo: Catalogo;
  marcas: Marcas;
  max?: number;
  className?: string;
}) {
  const etiquetas = catalogo.etiquetas.filter((e) => marcas.etiquetaIds.includes(e.id));
  const listas = catalogo.listas.filter((l) => marcas.listaIds.includes(l.id));
  if (etiquetas.length === 0 && listas.length === 0) return null;
  const dica = [
    etiquetas.length ? `Etiquetas: ${etiquetas.map((e) => e.nome).join(", ")}` : "",
    listas.length ? `Listas: ${listas.map((l) => l.nome).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <span className={`flex min-w-0 flex-wrap items-center gap-1 text-[10.5px] font-semibold italic leading-4 ${className}`} title={dica}>
      {etiquetas.slice(0, max).map((e) => (
        <span key={e.id} className={`inline-flex max-w-[130px] items-center gap-0.5 rounded-full px-1.5 ${estiloEtiqueta(e.cor)}`}>
          <Tag size={9} className="shrink-0" aria-label="Etiqueta" />
          <span className="truncate">{e.nome}</span>
        </span>
      ))}
      {etiquetas.length > max && <span className="opacity-70">+{etiquetas.length - max}</span>}
      {listas.slice(0, max).map((l) => (
        <span key={l.id} className="inline-flex max-w-[130px] items-center gap-0.5 opacity-70">
          <ListChecks size={10} className="shrink-0" aria-label="Lista" />
          <span className="truncate">{l.nome}</span>
        </span>
      ))}
      {listas.length > max && <span className="opacity-70">+{listas.length - max}</span>}
    </span>
  );
}

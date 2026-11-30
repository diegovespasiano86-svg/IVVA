const PASSOS = [
  { titulo: "Escolha sua conta", texto: "Toque em Conectar e entre com o seu Google." },
  { titulo: "Passe pelo aviso", texto: "Se aparecer \u201cO Google não verificou este app\u201d: Avançado → Acessar ivva." },
  { titulo: "Marque a agenda", texto: "Marque a caixa da agenda e toque em Continuar." },
];

/** Passo a passo curto para quem vai conectar o Google Agenda. */
export default function GooglePassos() {
  return (
    <ol className="grid w-full gap-2 sm:grid-cols-3">
      {PASSOS.map((p, i) => (
        <li key={p.titulo} className="flex gap-2 rounded-[12px] bg-surface-soft px-3 py-2.5">
          <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple text-[11px] font-extrabold text-white">
            {i + 1}
          </span>
          <span className="text-[12px] text-ink-soft">
            <b className="block text-[12.5px] text-ink">{p.titulo}</b>
            {p.texto}
          </span>
        </li>
      ))}
    </ol>
  );
}

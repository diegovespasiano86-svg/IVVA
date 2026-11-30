"use client";

// Balão de explicação: aparece sobre qualquer elemento com data-ajuda, no mouse, no teclado ou no toque.
import { useEffect, useState } from "react";

type Balao = { t: string; x: number; y: number; acima: boolean; l: number };

export default function Dica() {
  const [b, setB] = useState<Balao | null>(null);
  useEffect(() => {
    const achar = (alvo: EventTarget | null) => (alvo instanceof Element ? alvo.closest<HTMLElement>(".cc [data-ajuda]") : null);
    const mostrar = (ev: Event) => {
      const el = achar(ev.target);
      if (!el) return setB(null);
      const r = el.getBoundingClientRect();
      const l = Math.min(300, window.innerWidth - 24);
      const acima = r.bottom > window.innerHeight - 170;
      setB({ t: el.dataset.ajuda!, l, acima, x: Math.max(12, Math.min(r.left + r.width / 2 - l / 2, window.innerWidth - l - 12)), y: acima ? window.innerHeight - r.top + 8 : r.bottom + 8 });
    };
    const sumir = () => setB(null);
    const tecla = (ev: KeyboardEvent) => ev.key === "Escape" && sumir();
    document.addEventListener("mouseover", mostrar);
    document.addEventListener("focusin", mostrar);
    document.addEventListener("focusout", sumir);
    document.addEventListener("keydown", tecla);
    window.addEventListener("scroll", sumir, true);
    return () => {
      document.removeEventListener("mouseover", mostrar);
      document.removeEventListener("focusin", mostrar);
      document.removeEventListener("focusout", sumir);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("scroll", sumir, true);
    };
  }, []);
  if (!b) return null;
  return <div className="balao" role="tooltip" style={{ left: b.x, width: b.l, [b.acima ? "bottom" : "top"]: b.y }}>{b.t}</div>;
}

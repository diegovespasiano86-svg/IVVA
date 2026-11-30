"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

// Fixar, marcar como não lida e "já li": preferências de quem usa, guardadas neste navegador.
export type Marcas = {
  fixadas: string[];
  naoLidas: string[];
  /** conversa -> data da última mensagem vista */
  vistas: Record<string, string>;
};

const CHAVE = "ivva-atendimento-marcas";
const VAZIO: Marcas = { fixadas: [], naoLidas: [], vistas: {} };
const EVENTO = "ivva-marcas";
let memoria = "";

function lerTexto() {
  try {
    return localStorage.getItem(CHAVE) ?? "";
  } catch {
    return memoria;
  }
}

function interpretar(texto: string): Marcas {
  try {
    return texto ? { ...VAZIO, ...(JSON.parse(texto) as Partial<Marcas>) } : VAZIO;
  } catch {
    return VAZIO;
  }
}

function assinar(avisar: () => void) {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener("storage", avisar);
  };
}

export function useMarcas() {
  const texto = useSyncExternalStore(assinar, lerTexto, () => "");
  const marcas = useMemo(() => interpretar(texto), [texto]);
  const mudar = useCallback((f: (m: Marcas) => Marcas) => {
    const novo = JSON.stringify(f(interpretar(lerTexto())));
    memoria = novo;
    try {
      localStorage.setItem(CHAVE, novo);
    } catch {}
    window.dispatchEvent(new Event(EVENTO));
  }, []);
  return { marcas, mudar };
}

export const alternar = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);

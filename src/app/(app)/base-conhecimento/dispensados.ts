// Pares que o dono marcou como "são diferentes": a auditoria não pergunta de novo neste navegador.
const CHAVE = "ivva:pares-diferentes";
const ouvintes = new Set<() => void>();

export function lerDispensados(): string {
  try {
    return localStorage.getItem(CHAVE) ?? "[]";
  } catch {
    return "[]";
  }
}

export function conjuntoDispensados(bruto = lerDispensados()): Set<string> {
  try {
    return new Set(JSON.parse(bruto) as string[]);
  } catch {
    return new Set();
  }
}

export function dispensar(ids: string[]) {
  if (!ids.length) return;
  try {
    localStorage.setItem(CHAVE, JSON.stringify([...new Set([...conjuntoDispensados(), ...ids])].slice(-500)));
  } catch {
    /* sem armazenamento: só pergunta de novo depois */
  }
  ouvintes.forEach((f) => f());
}

export function assinarDispensados(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

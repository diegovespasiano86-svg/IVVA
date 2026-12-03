"use client";

/** Abre o "Pergunte a Ivva" do topo da tela. */
export default function AbrirIvva({ children = "✨ Pergunte à Ivva", className }: { children?: React.ReactNode; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("ivva:abrir"))}>
      {children}
    </button>
  );
}

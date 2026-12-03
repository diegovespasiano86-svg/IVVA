"use client";

import { Download } from "lucide-react";

export default function BaixarCsv({ nome, conteudo, rotulo, className = "btn btn-secondary btn-sm" }: { nome: string; conteudo: string; rotulo: string; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        const url = URL.createObjectURL(new Blob(["﻿" + conteudo], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = nome;
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      <Download size={13} /> {rotulo}
    </button>
  );
}

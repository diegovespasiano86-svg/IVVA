import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CAMPOS } from "@/lib/evolucao";
import { situacao, type LinhaAdmin } from "../situacao";

/** Planilha (CSV) com o marco zero e o número mais recente de cada cliente. Só a equipe da ivva. */
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_evolucao_lista");
  if (error) return new NextResponse("Forbidden", { status: 403 });
  // Texto que começa com = + - @ vira fórmula no Excel: ganha um apóstrofo.
  const celula = (v: unknown) => {
    let s = typeof v === "number" ? String(v).replace(".", ",") : String(v ?? "");
    if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const cabeca = ["Cliente", "Administrador", "E-mail", "Plano", "Situação", "Marco zero em", "Próxima revisão", "Faixa informada", ...CAMPOS.flatMap((c) => [`${c.rotulo} (antes)`, `${c.rotulo} (hoje)`])];
  const linhas = ((data ?? []) as LinhaAdmin[]).map((l) => [
    l.nome, l.dono_nome, l.dono_email, l.plano, situacao(l).rotulo, l.zero_em, l.proxima, l.faixa,
    ...CAMPOS.flatMap((c) => [l.zero?.[c.id], l.atual?.[c.id]]),
  ]);
  const csv = "﻿" + [cabeca, ...linhas].map((r) => r.map(celula).join(";")).join("\r\n");
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="diagnosticos-ivva.csv"' } });
}

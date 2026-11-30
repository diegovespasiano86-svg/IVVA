"use client";

import { usePathname } from "next/navigation";
import { Eye } from "lucide-react";
import { pode, regraDaRota } from "@/lib/permissoes";

/** Quem só pode ver uma tela enxerga tudo, com os campos e botões desligados. */
export default function TravaLeitura({ role, permissoes, children }: { role: string; permissoes: unknown; children: React.ReactNode }) {
  const regra = regraDaRota(usePathname());
  const soVer = Boolean(regra && (regra.area === "robo" || regra.area === "clientes" || regra.area === "campanhas") && !pode({ role, permissoes }, regra.area));
  if (!soVer) return <>{children}</>;
  return (
    <>
      <p role="status" className="mb-4 flex items-center gap-2 rounded-[12px] border border-border bg-surface-soft px-4 py-3 text-[13px] font-semibold text-ink-soft">
        <Eye size={16} aria-hidden /> Somente visualização. Para configurar esta tela, peça ao administrador.
      </p>
      <fieldset disabled className="m-0 min-w-0 border-0 p-0">
        {children}
      </fieldset>
    </>
  );
}

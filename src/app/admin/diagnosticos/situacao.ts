import type { Numeros } from "@/lib/evolucao";

export type LinhaAdmin = {
  tenant_id: string;
  nome: string;
  plano: string | null;
  criado_em: string;
  dono_nome: string | null;
  dono_email: string | null;
  enviado_em: string | null;
  faixa: string | null;
  zero: Numeros | null;
  zero_em: string | null;
  atual: Numeros | null;
  atual_em: string | null;
  proxima: string | null;
  pedido_em: string | null;
};

export function situacao(l: LinhaAdmin): { rotulo: string; classe: string } {
  if (!l.zero) return { rotulo: "Sem marco zero", classe: "badge-neutral" };
  if (l.zero.faturamento === undefined) return { rotulo: "Marco zero incompleto", classe: "badge-warn" };
  const dias = l.proxima ? (new Date(`${l.proxima}T12:00:00`).getTime() - new Date().getTime()) / 86400000 : 999;
  if (dias < 0) return { rotulo: "Revisão atrasada", classe: "badge-warn" };
  if (dias <= 30) return { rotulo: "Revisão vencendo", classe: "badge-warn" };
  return { rotulo: "Em dia", classe: "badge-success" };
}

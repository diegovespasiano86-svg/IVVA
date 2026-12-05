import { createClient } from "@/lib/supabase/server";
import { temRecurso } from "@/lib/planos";
import ProfissionaisCard, { type ConvitePendenteItem, type ProfissionalItem } from "./profissionais-card";

/** "Quem atende" com o que já está salvo, para o dono. Usado na implantação (no Calendário, a tela monta o seu). */
export default async function EquipeConteudo() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ data: profissionais }, { data: eu }, { data: convites }, { data: tenant }] = await Promise.all([
    supabase.from("professionals").select("id, nome, cor, comissao_pct").order("nome"),
    supabase.from("users").select("professional_id").eq("id", user?.id ?? "").maybeSingle(),
    supabase.from("invites").select("id, nome, email, role").eq("status", "pendente").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
    supabase.from("tenants").select("plano").maybeSingle(),
  ]);
  const itens: ProfissionalItem[] = (profissionais ?? []).map((p) => ({
    id: p.id,
    nome: p.nome,
    cor: p.cor,
    comissao_pct: Number(p.comissao_pct ?? 0),
    ehDono: p.id === eu?.professional_id,
  }));
  const pendentes: ConvitePendenteItem[] = (convites ?? []).map((c) => ({
    id: c.id,
    nome: c.nome,
    email: c.email,
    papel: c.role === "dono" ? "dono" : "profissional",
  }));
  return <ProfissionaisCard profissionais={itens} convites={pendentes} mostrarComissao={temRecurso(tenant?.plano, "comissao_automatica")} />;
}

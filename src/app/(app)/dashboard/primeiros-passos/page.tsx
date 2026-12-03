import { redirect } from "next/navigation";
import { ListChecks } from "lucide-react";
import PageHeader from "@/components/page-header";
import PrimeirosPassos from "@/components/primeiros-passos";
import { createClient } from "@/lib/supabase/server";
import { termosDoNegocio } from "@/lib/termos";

export const dynamic = "force-dynamic";

export default async function PrimeirosPassosPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, tenants(segmento, termos)").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  const t = perfil.tenants as unknown as { segmento: string | null; termos: unknown } | null;

  return (
    <div>
      <PageHeader icon={ListChecks} title="Primeiros passos" subtitle="A ordem certa para o robô atender pelo seu negócio. Cada passo tem um vídeo curto." />
      <PrimeirosPassos termos={termosDoNegocio(t?.segmento, t?.termos)} sempre />
    </div>
  );
}

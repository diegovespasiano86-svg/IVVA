import { RotateCcw } from "lucide-react";
import { redirect } from "next/navigation";
import PageHeader from "@/components/page-header";
import { createClient } from "@/lib/supabase/server";
import RestaurarFabrica from "../conta/restaurar-fabrica";

export default async function RestaurarPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: perfil } = await supabase.from("users").select("role").eq("id", user.id).maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon={RotateCcw} title="Restaurar" subtitle="Apague o que já foi preenchido e comece do zero" />
      <RestaurarFabrica />
    </div>
  );
}

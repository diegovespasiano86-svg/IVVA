import AbasRobo from "@/components/abas-robo";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { linkBloco } from "@/lib/implantacao-link";
import RegrasConteudo from "./conteudo";

export default async function RegrasDoRoboPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes").eq("id", user?.id ?? "").maybeSingle();

  if (!pode(perfil, "robo", "ver")) {
    return <div className="card px-6 py-14 text-center text-[13px] text-ink-faint">Só o dono do negócio configura o robô.</div>;
  }

  return (
    <div>
      <AbasRobo ativa="/robo/regras" />
      <RegrasConteudo linkHorario={linkBloco("horario")} />
    </div>
  );
}

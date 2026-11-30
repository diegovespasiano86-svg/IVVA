import AbasRobo from "@/components/abas-robo";
import { createClient } from "@/lib/supabase/server";
import RegrasForm from "./regras-form";

export default async function RegrasDoRoboPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role").eq("id", user?.id ?? "").maybeSingle();

  if (perfil?.role !== "dono") {
    return <div className="card px-6 py-14 text-center text-[13px] text-ink-faint">Só o dono do negócio configura o robô.</div>;
  }

  const { data: s } = await supabase.from("bot_settings").select("*").maybeSingle();

  return (
    <div>
      <AbasRobo ativa="/robo/regras" />
      <RegrasForm key={s?.updated_at ?? "novo"} salvo={s} />
    </div>
  );
}

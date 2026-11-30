import AbasRobo from "@/components/abas-robo";
import { createClient } from "@/lib/supabase/server";
import RegrasForm from "./regras-form";
import { pode } from "@/lib/permissoes";

export default async function RegrasDoRoboPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, permissoes").eq("id", user?.id ?? "").maybeSingle();

  if (!pode(perfil, "robo", "ver")) {
    return <div className="card px-6 py-14 text-center text-[13px] text-ink-faint">Só o dono do negócio configura o robô.</div>;
  }

  const [{ data: s }, { data: estagios }, { data: negocio }] = await Promise.all([
    supabase.from("bot_settings").select("*").maybeSingle(),
    supabase.from("funnel_stages").select("key, label").order("posicao", { ascending: true }),
    supabase.from("tenants").select("horario_abertura, horario_fechamento, dias_funcionamento").maybeSingle(),
  ]);

  return (
    <div>
      <AbasRobo ativa="/robo/regras" />
      <RegrasForm key={s?.updated_at ?? "novo"} salvo={s} estagios={estagios ?? []}
        agenda={{ de: negocio?.horario_abertura ?? "09:00", ate: negocio?.horario_fechamento ?? "19:00", dias: negocio?.dias_funcionamento ?? [1, 2, 3, 4, 5] }}
      />
    </div>
  );
}

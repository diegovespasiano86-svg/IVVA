import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import PageHeader from "@/components/page-header";
import { createClient } from "@/lib/supabase/server";
import { limiteAcessos, mensagemLimiteAcessos } from "@/lib/limite-acessos";
import { AREAS } from "@/lib/permissoes";
import PermissoesEquipe from "../conta/permissoes-equipe";
import ResumoPessoa from "../conta/resumo-pessoa";
import InviteForm from "../conta/invite-form";
import { revogarConvite } from "../conta/actions";

const PASSOS = ["Convide pelo nome e e-mail", "A pessoa aceita e cria a senha", "Você escolhe o que ela pode fazer"];

/** Tudo o que é da equipe: quem tem acesso, o que cada pessoa pode fazer e os convites. */
export default async function EquipePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("role, tenants(plano)").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  const plano = (perfil.tenants as unknown as { plano: string } | null)?.plano;

  const [{ data: equipe }, { data: convites }] = await Promise.all([
    supabase.from("users").select("id, nome, email, role, permissoes, professional_id").order("nome"),
    supabase.from("invites").select("id, nome, email, role, permissoes").eq("status", "pendente").order("created_at", { ascending: false }),
  ]);
  // Quem tem permissões para escolher vem primeiro; o administrador fica no fim.
  const pessoas = [...(equipe ?? [])].sort((a, b) => Number(a.role === "dono") - Number(b.role === "dono"));
  const pendentes = convites ?? [];
  const semUsuario = !pessoas.some((u) => u.role !== "dono") && !pendentes.some((c) => c.role !== "dono");
  const limite = limiteAcessos(plano);
  const usados = pessoas.length + pendentes.length;
  const cheio = usados >= limite;

  const convidar = (
    <section id="convidar" className="card px-5 py-4">
      <p className="text-[15px] font-extrabold">Convidar pessoa</p>
      <p className={`mb-3 text-[12.5px] ${cheio ? "font-semibold text-coral" : "text-ink-soft"}`}>
        {usados} de {limite} acessos em uso{cheio ? `. ${mensagemLimiteAcessos(plano)}` : ""}
      </p>
      <InviteForm />
    </section>
  );

  return (
    <div className="max-w-[860px]">
      <PageHeader icon={Users} title="Equipe" subtitle="Quem acessa e o que cada pessoa pode fazer" />

      <ol className="mb-4 grid gap-2 sm:grid-cols-3">
        {PASSOS.map((p, i) => (
          <li key={p} className="card flex items-center gap-2.5 px-3.5 py-3 text-[12.5px] font-bold">
            <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple text-[12px] font-extrabold text-white">
              {i + 1}
            </span>
            {p}
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-4">
        {semUsuario && convidar}

        {semUsuario && (
          <section className="card px-5 py-4">
            <p className="text-[15px] font-extrabold">O que você vai poder escolher</p>
            <p className="mb-2 text-[12.5px] text-ink-soft">Os botões aparecem aqui assim que você convidar alguém.</p>
            <ul className="divide-y divide-border">
              {AREAS.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-[12.5px] font-bold">{a.nome}</span>
                  <span className="text-[12px] text-ink-faint">{a.opcoes.map((o) => o.rotulo).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {pendentes.length > 0 && (
          <section className="card px-5 py-4">
            <p className="mb-3 text-[15px] font-extrabold">Convites pendentes</p>
            <div className="flex flex-col gap-2">
              {pendentes.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold">{c.nome}</p>
                    <p className="break-all text-[11.5px] text-ink-faint">
                      {c.email} · {c.role === "dono" ? "Administrador" : "Usuário"} · aguardando aceitar
                    </p>
                  </div>
                  <form action={revogarConvite}>
                    <input type="hidden" name="id" value={c.id} />
                    <button type="submit" className="btn btn-ghost btn-sm">
                      Cancelar convite
                    </button>
                  </form>
                  {c.role !== "dono" && <PermissoesEquipe alvo="convite" id={c.id} nome={c.nome} permissoes={c.permissoes} />}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="card px-5 py-4">
          <p className="mb-3 text-[15px] font-extrabold">Pessoas com acesso</p>
          <div className="flex flex-col gap-3">
            {pessoas.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold">{u.nome}</p>
                  <p className="break-all text-[11.5px] text-ink-faint">{u.email}</p>
                </div>
                <span className="rounded-full bg-surface-soft px-2.5 py-0.5 text-[11px] font-bold text-ink-soft">
                  {u.role === "dono" ? "Administrador · acesso total" : "Usuário"}
                </span>
                {u.role !== "dono" && <PermissoesEquipe alvo="usuario" id={u.id} nome={u.nome} permissoes={u.permissoes} />}
                <ResumoPessoa supabase={supabase} userId={u.id} professionalId={u.professional_id} />
              </div>
            ))}
          </div>
        </section>

        {!semUsuario && convidar}
      </div>
    </div>
  );
}

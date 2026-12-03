import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import { urlDaMidia } from "@/lib/midias";
import AbrirIvva from "@/components/abrir-ivva";
import { CapaEscolha } from "./escolha-tipo";

export const dynamic = "force-dynamic";

const FUSO = "America/Sao_Paulo";

export default async function BoasVindasPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("nome, role, tenants(nome, identidade_assistente)").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  const negocio = perfil.tenants as unknown as { nome: string; identidade_assistente: { nome_assistente?: string } | null } | null;
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: FUSO });

  const [{ tipo, escolhido }, { data: itens, count: totalItens }, { data: fotos }, { data: agendaHoje }, { count: conhecimento }, { data: conta }] = await Promise.all([
    carregarTipoNegocio(supabase),
    supabase.from("products").select("id, nome", { count: "exact" }).eq("ativo", true).neq("tipo", "insumo").order("nome").limit(200),
    supabase.from("midias").select("path, product_id").eq("tipo", "foto").not("product_id", "is", null).limit(500),
    supabase.from("appointments").select("data_hora, servico, contacts(nome)").neq("status", "cancelado").gte("data_hora", `${hoje}T00:00:00-03:00`).lte("data_hora", `${hoje}T23:59:59-03:00`).order("data_hora").limit(3),
    supabase.from("knowledge_base").select("id", { count: "exact", head: true }),
    supabase.from("whatsapp_accounts").select("status").maybeSingle(),
  ]);

  const fotoDe = new Map<string, string>();
  for (const f of fotos ?? []) if (!fotoDe.has(f.product_id)) fotoDe.set(f.product_id, urlDaMidia(process.env.NEXT_PUBLIC_SUPABASE_URL!, f.path));
  const comFoto = (itens ?? []).filter((i) => fotoDe.has(i.id)).length;
  const vitrine = [...(itens ?? [])].sort((a, b) => Number(fotoDe.has(b.id)) - Number(fotoDe.has(a.id))).slice(0, 4);
  const servicos = tipo === "servicos";
  const assistente = negocio?.identidade_assistente?.nome_assistente || "a Ivva";

  const passos = [
    { id: "catalogo", grande: true, href: "/catalogo", titulo: servicos ? "Seus serviços, com foto e preço" : "Seu catálogo, com foto e preço", texto: `${comFoto} de ${totalItens ?? 0} itens já têm foto. O robô só fala o preço que estiver aqui.`, acao: "Montar catálogo", feito: false },
    { id: "agenda", grande: true, href: "/calendario", titulo: servicos ? "Sua agenda" : tipo === "ambos" ? "Agenda e entregas" : "Entregas e horários", texto: `${(agendaHoje ?? []).length} compromisso(s) hoje. O robô marca sozinho no horário que você definir.`, acao: "Abrir agenda", feito: false },
    { id: "ensinar", href: "/base-conhecimento", titulo: "Criar o atendente", texto: "A Ivva pergunta, você responde.", acao: "Começar", feito: (conhecimento ?? 0) > 0 },
    { id: "testar", href: "/robo/simulador", titulo: "Testar como cliente", texto: "Converse antes de ligar.", acao: "Testar", feito: false },
    { id: "whats", href: "/canais", titulo: "Conectar o WhatsApp", texto: "Ligue o número do negócio para o robô atender.", acao: "Conectar", feito: conta?.status === "ativo" },
  ];

  return (
    <div>
      <CapaEscolha atual={tipo} escolhido={escolhido} negocio={negocio?.nome ?? "Seu negócio"} assistente={assistente} />

      <h2 id="caminho" className="mb-2 scroll-mt-20 text-[18px] font-extrabold">Seu caminho, em 5 passos</h2>
      <div className="caminho">
        {passos.map((p, k) => (
          <Link key={p.id} href={p.href} className={`passo ${p.grande ? "grande" : ""} p-${p.id}`}>
            <span className="num">{k + 1}</span>
            {p.id === "catalogo" && (
              <span className="mini-vitrine" aria-hidden>
                {vitrine.length ? (
                  vitrine.map((i, h) =>
                    fotoDe.has(i.id) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={i.id} src={fotoDe.get(i.id)} alt="" style={{ "--h": h } as React.CSSProperties} />
                    ) : (
                      <i key={i.id} style={{ "--h": h } as React.CSSProperties}>{i.nome.slice(0, 1).toUpperCase()}</i>
                    ),
                  )
                ) : (
                  <i style={{ "--h": 1 } as React.CSSProperties}>＋</i>
                )}
              </span>
            )}
            {p.id === "agenda" && (
              <span className="mini-agenda" aria-hidden>
                {(agendaHoje ?? []).length ? (
                  (agendaHoje ?? []).map((a) => (
                    <i key={a.data_hora}>
                      <b>{new Date(a.data_hora).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}</b> {(a.contacts as unknown as { nome: string } | null)?.nome ?? a.servico ?? "Cliente"}
                    </i>
                  ))
                ) : (
                  <i><b>Hoje</b> agenda livre</i>
                )}
              </span>
            )}
            <strong>{p.titulo}</strong>
            <small>{p.texto}</small>
            <span className="vai">{p.feito ? "✓ Feito" : `${p.acao} →`}</span>
          </Link>
        ))}
      </div>

      <section className="card px-5 py-4">
        <h3 className="text-[15px] font-extrabold">Peça qualquer coisa, em português</h3>
        <p className="text-[13px] text-ink-soft">A Ivva abre telas, explica como usar e mostra o que falta no seu cadastro.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {["Me leva para o funil", "O que falta no meu cadastro?", "Como ensino o robô?", "Onde vejo minhas vendas?"].map((x) => (
            <AbrirIvva key={x} className="rounded-full border border-border bg-surface px-3.5 py-1.5 text-[12.5px] font-bold text-ink-soft hover:border-purple hover:text-purple">{x}</AbrirIvva>
          ))}
          <Link href="/dashboard/primeiros-passos" className="rounded-full bg-purple px-3.5 py-1.5 text-[12.5px] font-bold text-white">Ver meus primeiros passos →</Link>
        </div>
      </section>
    </div>
  );
}

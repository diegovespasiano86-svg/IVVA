import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, Bot, CalendarDays, MessageCircle, Package, PlayCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { termosDoNegocio } from "@/lib/termos";
import { carregarTipoNegocio } from "@/lib/tipo-negocio";
import { EscolhaTipo, PreviaCelular } from "./escolha-tipo";

export const dynamic = "force-dynamic";

export default async function BoasVindasPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = await supabase.from("users").select("nome, role, tenants(nome, segmento, termos, identidade_assistente)").eq("id", user?.id ?? "").maybeSingle();
  if (perfil?.role !== "dono") redirect("/dashboard");
  const negocio = perfil.tenants as unknown as { nome: string; segmento: string | null; termos: unknown; identidade_assistente: { nome_assistente?: string } | null } | null;
  const { tipo, escolhido } = await carregarTipoNegocio(supabase);
  const termos = termosDoNegocio(negocio?.segmento, negocio?.termos);
  const nome = (perfil.nome ?? "").trim().split(/\s+/)[0];

  const caminho = [
    { icon: Package, titulo: "Seu catálogo, com preço e foto", texto: "O robô só fala o preço que estiver cadastrado.", href: "/catalogo", acao: "Abrir catálogo" },
    { icon: CalendarDays, titulo: "Agenda e horários", texto: `Os dias e horários em que o robô pode marcar ${termos.agendamentos.toLowerCase()}.`, href: "/calendario", acao: "Abrir agenda" },
    { icon: BookOpen, titulo: "Ensinar o robô", texto: "Regras, endereço, formas de pagamento e perguntas frequentes.", href: "/base-conhecimento", acao: "Ensinar" },
    { icon: Bot, titulo: "Testar como cliente", texto: "Converse com o robô antes de ligar no WhatsApp.", href: "/robo/simulador", acao: "Testar" },
    { icon: MessageCircle, titulo: "Conectar o WhatsApp", texto: "Ligue o número do negócio para o robô começar a atender.", href: "/canais", acao: "Conectar" },
  ];

  return (
    <div>
      <section className="page-hero mb-4">
        <div className="relative z-10">
          <p className="text-[12.5px] font-bold uppercase tracking-wider text-white/60">{negocio?.nome ?? "Seu negócio"}</p>
          <h1 className="mt-1 font-display text-[26px] font-extrabold text-white">Boas-vindas{nome ? `, ${nome}` : ""}</h1>
          <p className="mt-1 max-w-[560px] text-[13.5px] text-white/75">Veja o vídeo de abertura e siga o caminho para deixar o seu atendente pronto.</p>
          <Link href="/dashboard/primeiros-passos" className="btn btn-secondary btn-sm mt-3">
            Ver meus primeiros passos
          </Link>
        </div>
      </section>

      <section className="card mb-4 overflow-hidden">
        <div className="grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <video src="/ajuda/boas-vindas.mp4" poster="/ajuda/boas-vindas.jpg" controls playsInline preload="none" className="aspect-video w-full bg-black" />
          <div className="flex flex-col justify-center gap-2 px-5 py-5">
            <p className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-purple">
              <PlayCircle size={14} /> Comece por aqui
            </p>
            <h2 className="text-[18px] font-extrabold leading-tight">Deixe o seu robô pronto em poucos passos</h2>
            <p className="text-[13px] leading-snug text-ink-soft">Cada tela tem um vídeo curto explicando para que serve e como usar.</p>
            <Link href="/ajuda" className="mt-1 text-[12.5px] font-bold text-purple hover:underline">
              Ver todos os guias e vídeos
            </Link>
          </div>
        </div>
      </section>

      <EscolhaTipo atual={tipo} escolhido={escolhido} />
      <PreviaCelular negocio={negocio?.nome ?? "sua loja"} assistente={negocio?.identidade_assistente?.nome_assistente || "a assistente"} tipo={tipo} />

      <h2 className="mb-2 text-[16px] font-extrabold">Seu caminho, em 5 passos</h2>
      <ol className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {caminho.map((p, i) => {
          const Icon = p.icon;
          return (
            <li key={p.href} className="card card-lift relative flex flex-col gap-2 px-4 py-4">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#2fbf9f] via-[#8b7fe8] to-[#ff6b5b] text-white">
                  <Icon size={18} />
                </span>
                <span className="text-[12px] font-extrabold text-ink-faint">{i + 1}º</span>
              </div>
              <p className="text-[14px] font-bold leading-tight">{p.titulo}</p>
              <p className="text-[12.5px] leading-snug text-ink-soft">{p.texto}</p>
              <Link href={p.href} className="mt-auto text-[12.5px] font-bold text-purple after:absolute after:inset-0">
                {p.acao} →
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

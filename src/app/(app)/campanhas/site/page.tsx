import Link from "next/link";
import { redirect } from "next/navigation";
import { Globe } from "lucide-react";
import Guia from "@/components/guia";
import PageHeader from "@/components/page-header";
import Janela, { Conversa } from "@/components/janela";
import LinkPublico from "../../robo/link-publico";
import { sessaoDono } from "@/lib/dono";
import { origemDoApp } from "@/lib/origem";
import { hojeSP } from "@/lib/crm-tarefas";
import { carregarTipoNegocio, type TipoNegocio } from "@/lib/tipo-negocio";
import { Artigo, BotaoDoSite } from "./ferramentas";

export const dynamic = "force-dynamic";
export const metadata = { title: "Site, chat e blog" };

const MODOS = {
  sozinha: ["🤖 A ivva faz sozinha", "bg-teal/15 text-teal"],
  cria: ["✍️ A ivva cria, você publica", "bg-purple/15 text-purple"],
  conecta: ["🔌 Precisa conectar · em breve", "bg-[#fdf0dc] text-[#7a4a00]"],
} as const;

function recursos(tipo: TipoNegocio) {
  const s = tipo === "servicos";
  return [
    { icone: "💬", titulo: "Chat da ivva no seu site", modo: "sozinha" as const, como: "Um botão no seu site abre a conversa com o mesmo robô do WhatsApp.", ajuda: "Atende à noite e no fim de semana quem estava só olhando.", atrapalha: "Se a base estiver incompleta, o visitante recebe “vou confirmar”.", precisa: "Ligar o link público e colar uma linha de código no site, uma única vez.",
      pratica: <Conversa falas={[{ quem: "Visitante, 22h14", texto: s ? "Vocês atendem aos sábados?" : "Vocês entregam no meu bairro?" }, { quem: "Robô", texto: s ? "Posso te explicar como funciona o atendimento. Para marcar, é só chamar no WhatsApp." : "Te explico a entrega agora. Para fechar o pedido, é só chamar no WhatsApp.", nossa: true }]} /> },
    { icone: "📸", titulo: "Responder mensagens do Instagram", modo: "conecta" as const, como: "Comentários com uma palavra-chave e mensagens no direct respondidos, com o contato entrando no CRM.", ajuda: "Não perde quem perguntou preço no post.", atrapalha: "Resposta automática em reclamação soa fria: nesses casos a ivva chama você.", precisa: "Conta profissional do Instagram e a liberação da Meta, que ainda está em andamento. A ivva nunca pede a sua senha.",
      pratica: <Conversa falas={[{ quem: "Comentário no post", texto: "PREÇO" }, { quem: "Direct automático", texto: "Oi! Te chamei aqui com os valores 😉 O que você procura?", nossa: true }]} /> },
    { icone: "📝", titulo: "Artigo de blog", modo: "cria" as const, como: "Um texto que responde uma dúvida que as pessoas pesquisam no Google.", ajuda: "Quem busca a resposta pode chegar até você sem anúncio.", atrapalha: "O resultado demora meses e não é garantido. Texto sem revisão pode ter erro.", precisa: "A Ivva escreve o rascunho, você revisa e publica. Sem blog? Use nas redes ou no perfil do Google.",
      pratica: <p className="rounded-xl bg-surface-soft px-4 py-3 text-[13px]">Pessoa pesquisa no Google → encontra o seu artigo → toca em “Falar no WhatsApp” → conversa com o robô.</p> },
    { icone: "🪧", titulo: "Avisos no site", modo: "conecta" as const, como: "Um balão aparece quando o visitante vai sair, oferecendo conversa.", ajuda: "Transforma visita em contato.", atrapalha: "Muitos avisos irritam. Use um ou dois.", precisa: "Vem em uma próxima atualização do botão do site.",
      pratica: <div className="rounded-xl bg-surface-soft px-4 py-3 text-[13px]"><b>Antes de ir: ficou alguma dúvida?</b><p>Respondo agora pelo chat.</p></div> },
    { icone: "🗓️", titulo: "Posts para as redes", modo: "cria" as const, como: "A Ivva sugere o texto no Calendário de posts.", ajuda: "Acaba a dúvida de “o que postar hoje”.", atrapalha: "Sem foto real o post rende pouco.", precisa: "Você aprova, copia e publica.",
      pratica: <Conversa falas={[{ quem: "Sugestão da Ivva", texto: s ? "Agenda da próxima semana aberta. Chame no WhatsApp para reservar o seu horário." : "Pedidos para o fim de semana até quinta. Chame no WhatsApp.", nossa: true }]} /> },
  ];
}

export default async function SitePage() {
  const s = await sessaoDono();
  if (!s) redirect("/campanhas");
  const [{ data: estado }, { tipo }, origem, { data: assistente }] = await Promise.all([
    s.supabase.rpc("robo_publico_estado"),
    carregarTipoNegocio(s.supabase),
    origemDoApp(),
    s.supabase.from("tenants").select("identidade_assistente").maybeSingle(),
  ]);
  const publico = estado as { ativo: boolean; codigo: string | null } | null;
  const url = publico?.ativo && publico.codigo ? `${origem}/r/${publico.codigo}` : null;
  const nomeAssistente = (assistente?.identidade_assistente as { nome_assistente?: string } | null)?.nome_assistente;
  const saudacao = nomeAssistente ? `Oi! Aqui é ${nomeAssistente}. Posso ajudar?` : "Oi! Posso ajudar?";

  return (
    <div>
      <PageHeader icon={Globe} title="Site, chat e blog" subtitle="Sua presença na internet ligada ao atendimento. Veja o que cada coisa faz antes de ligar." />
      <Guia
        id="site"
        titulo="Vai conectar com o meu site e o Instagram?"
        texto="O chat entra no seu site com uma linha de código. Artigos e posts a ivva escreve e você aprova. O Instagram depende da liberação da Meta."
        passos={[{ titulo: "A ivva faz sozinha", texto: "Depois de ligado, não pede mais nada." }, { titulo: "A ivva cria, você publica", texto: "Nada sai sem a sua aprovação." }, { titulo: "Precisa conectar", texto: "Ainda vai ser liberado." }]}
      />
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {recursos(tipo).map((r) => (
          <article key={r.titulo} className="card flex flex-col px-5 py-4">
            <div className="flex items-start justify-between gap-2">
              <span aria-hidden className="text-[24px]">{r.icone}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${MODOS[r.modo][1]}`}>{MODOS[r.modo][0]}</span>
            </div>
            <h2 className="mt-2 text-[15px] font-extrabold">{r.titulo}</h2>
            <p className="mt-1 text-[13px] leading-snug">{r.como}</p>
            <p className="mt-2 text-[12.5px] leading-snug"><b>👍 Ajuda:</b> {r.ajuda}</p>
            <p className="mt-1 text-[12.5px] leading-snug"><b>👎 Pode atrapalhar:</b> {r.atrapalha}</p>
            <p className="mt-1 flex-1 text-[12px] leading-snug text-ink-soft"><b>O que precisa:</b> {r.precisa}</p>
            <div className="mt-3">
              <Janela botao="👁 Ver na prática" titulo={`Na prática: ${r.titulo}`} className="btn btn-primary btn-sm">
                {r.pratica}
                <p className="mt-2 text-[12px] text-ink-faint">Simulação para explicar o funcionamento.</p>
              </Janela>
              {r.titulo === "Posts para as redes" && <Link href="/campanhas/posts" className="btn btn-secondary btn-sm ml-2">Abrir calendário</Link>}
            </div>
          </article>
        ))}
      </div>

      <h2 className="mb-2 mt-5 text-[15px] font-extrabold">Colocar o chat no seu site</h2>
      <LinkPublico />
      <div className="grid gap-3.5 lg:grid-cols-2">
        <section className="card px-5 py-4">
          <p className="mb-2 text-[14px] font-bold">Estilo do botão de conversa</p>
          {url ? (
            <>
              <BotaoDoSite url={url} saudacao={saudacao} />
              <ol className="mt-3 list-decimal pl-5 text-[12.5px] text-ink-soft"><li>Copie a linha de código.</li><li>Cole no editor do seu site (ou envie para quem cuida dele).</li><li>Publique e teste o botão.</li></ol>
            </>
          ) : (
            <p className="rounded-[10px] bg-surface-soft px-4 py-6 text-center text-[13px] text-ink-faint">Ligue o link público acima para gerar o botão do seu site.</p>
          )}
        </section>
        <section className="card px-5 py-4">
          <p className="mb-2 text-[14px] font-bold">Escrever um artigo</p>
          <Artigo hoje={hojeSP()} />
        </section>
      </div>
    </div>
  );
}

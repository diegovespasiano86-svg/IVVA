import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarRange } from "lucide-react";
import Guia from "@/components/guia";
import PageHeader from "@/components/page-header";
import { sessaoDono } from "@/lib/dono";
import { hojeSP } from "@/lib/crm-tarefas";
import Quadro from "./quadro";
import type { Post } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendário de posts" };

const FIXAS: Record<string, string> = {
  "01-01": "Ano Novo", "02-14": "Valentine's Day", "03-08": "Dia da Mulher", "03-15": "Dia do Consumidor", "04-21": "Tiradentes", "05-01": "Dia do Trabalho",
  "06-12": "Dia dos Namorados", "06-24": "São João", "07-26": "Dia dos Avós", "09-07": "Independência", "09-15": "Dia do Cliente", "10-12": "Dia das Crianças",
  "10-31": "Halloween", "11-15": "Proclamação da República", "11-20": "Consciência Negra", "12-08": "Dia da Família", "12-24": "Véspera de Natal", "12-25": "Natal", "12-31": "Réveillon",
};

/** N-ésimo domingo do mês (mães e pais) e última sexta de novembro (Black Friday). */
function moveis(ano: number): Record<string, string> {
  const domingo = (mes: number, n: number) => {
    const primeiro = new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay();
    return `${ano}-${String(mes).padStart(2, "0")}-${String(1 + ((7 - primeiro) % 7) + (n - 1) * 7).padStart(2, "0")}`;
  };
  const quintaFeriado = 1 + ((4 - new Date(Date.UTC(ano, 10, 1)).getUTCDay() + 7) % 7) + 21;
  return { [domingo(5, 2)]: "Dia das Mães", [domingo(8, 2)]: "Dia dos Pais", [`${ano}-11-${String(quintaFeriado + 1).padStart(2, "0")}`]: "Black Friday" };
}

export default async function PostsPage(props: { searchParams: Promise<{ mes?: string }> }) {
  const { mes: pedido } = await props.searchParams;
  const s = await sessaoDono();
  if (!s) redirect("/campanhas");
  const hoje = hojeSP();
  const mes = /^20\d\d-(0[1-9]|1[0-2])$/.test(pedido ?? "") ? pedido! : hoje.slice(0, 7);
  const [ano, m] = mes.split("-").map(Number);
  const vizinho = (d: number) => new Date(Date.UTC(ano, m - 1 + d, 1)).toISOString().slice(0, 7);
  const { data } = await s.supabase.from("posts_calendario").select("id, data, rede, titulo, texto, situacao").gte("data", `${mes}-01`).lt("data", `${vizinho(1)}-01`).order("data");
  const datas: Record<string, string> = {};
  for (const [dia, nome] of Object.entries(FIXAS)) if (dia.startsWith(mes.slice(5))) datas[`${ano}-${dia}`] = nome;
  for (const [dia, nome] of Object.entries(moveis(ano))) if (dia.startsWith(mes)) datas[dia] = nome;
  const nomeMes = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div>
      <PageHeader
        icon={CalendarRange}
        title="Calendário de posts"
        subtitle={`Planeje ${nomeMes}.`}
        actions={
          <>
            <Link href={`/campanhas/posts?mes=${vizinho(-1)}`} className="btn btn-secondary btn-sm">← Anterior</Link>
            <Link href="/campanhas/posts" className="btn btn-secondary btn-sm">Hoje</Link>
            <Link href={`/campanhas/posts?mes=${vizinho(1)}`} className="btn btn-secondary btn-sm">Próximo →</Link>
          </>
        }
      />
      <Guia
        id="posts"
        titulo="Planeje antes, publique sem correria"
        texto="Marque o que vai postar e quando. As datas comemorativas já aparecem. A publicação é feita por você, na sua rede."
        passos={[{ titulo: "Toque no dia", texto: "Escreva o assunto." }, { titulo: "Peça a legenda", texto: "A Ivva escreve com os itens do seu catálogo." }, { titulo: "Publique", texto: "Copie, poste com a sua foto e marque como publicado." }]}
      />
      <Quadro mes={mes} posts={(data ?? []).map((p) => ({ ...p, texto: p.texto ?? "" })) as Post[]} datas={datas} hoje={hoje} />
    </div>
  );
}

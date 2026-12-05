import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Bloco, Implantacao } from "@/lib/implantacao";
import { horarioInicial, resumoHorario } from "@/lib/horario";
import { lerEndereco } from "@/lib/endereco";
import { temRecurso } from "@/lib/planos";
import { carregarTermos } from "@/lib/termos-servidor";
import { linkBloco } from "@/lib/implantacao-link";
import type { Respostas } from "@/lib/diagnostico";
import HorarioNegocio from "@/components/horario-negocio";
import ProdutoForm from "@/components/produto-form";
import ImportarItens from "@/app/(app)/catalogo/importar/importar-itens";
import Organizador from "@/app/(app)/base-conhecimento/organizador";
import GuiaIvva from "@/app/(app)/base-conhecimento/guia-ivva";
import EquipeConteudo from "@/app/(app)/calendario/equipe-conteudo";
import VendasConteudo from "@/app/(app)/robo/vendas/conteudo";
import RegrasConteudo from "@/app/(app)/robo/regras/conteudo";
import AssistantForm from "@/app/(app)/robo/assistant-form";
import SimuladorChat from "@/app/(app)/robo/simulador/chat";
import WhatsAppCartao from "@/app/(app)/canais/whatsapp-cartao";
import DiagnosticoBotao from "./diagnostico-botao";
import CatalogoAbas from "./catalogo-abas";
import AvisosBloco from "./avisos-bloco";

/**
 * O que aparece dentro de cada bloco aberto da implantação. Cada um é o MESMO componente da tela do menu,
 * com o que já está salvo: nada aqui guarda configuração própria.
 */
export default async function CorpoBloco({ bloco, imp, depois, nome, negocio }: { bloco: Bloco; imp: Implantacao; depois: string; nome: string; negocio: string }) {
  const supabase = await createClient();

  switch (bloco.k) {
    case "tipo":
      return (
        <div>
          <p className="text-[13px] text-ink-soft">
            A escolha fica na capa, no topo desta tela.{" "}
            {imp.tipoEscolhido ? "Dá para trocar quando quiser." : "Marcamos o que parece pelo seu cadastro: confirme para personalizar."}
          </p>
          <Link href="#capa" className="btn btn-primary btn-md mt-3">
            Escolher na capa ↑
          </Link>
        </div>
      );

    case "diag": {
      const { data } = await supabase.rpc("diagnostico_meu");
      const d = (data ?? {}) as { respostas?: Respostas; etapa?: number; enviado?: boolean };
      return (
        <div>
          {d.enviado ? (
            <>
              <p className="text-[13px] text-ink-soft">Enviado. O time de implantação já recebeu. Suas prioridades, em ordem:</p>
              <ol className="mt-2 flex list-decimal flex-col gap-0.5 pl-5 text-[13px]">
                {(Array.isArray(d.respostas?.prioridades) ? (d.respostas.prioridades as string[]) : []).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <p className="mb-3 text-[13px] text-ink-soft">
                Tempo de negócio, clientes, como atende hoje, dores e prioridades. As respostas ficam salvas a cada etapa.
              </p>
              <DiagnosticoBotao nome={nome} negocio={negocio} respostas={d.respostas ?? {}} etapa={d.etapa ?? 0} />
            </>
          )}
        </div>
      );
    }

    case "horario": {
      const [{ data: t }, end] = await Promise.all([
        supabase.from("tenants").select("horario_abertura, horario_fechamento, dias_funcionamento, horarios_semana").maybeSingle(),
        lerEndereco(supabase),
      ]);
      const enderecoNaBase = !end && Boolean(imp.guia.passos.find((p) => p.id === "endereco")?.feito);
      return (
        <HorarioNegocio
          inicial={horarioInicial(t)}
          salvo={Boolean(t?.horarios_semana)}
          endereco={end?.endereco ?? ""}
          cidade={end?.cidade ?? ""}
          enderecoNaBase={enderecoNaBase}
          depoisDeSalvar={depois}
        />
      );
    }

    case "catalogo": {
      const [{ data: perfil }, termos] = await Promise.all([supabase.from("users").select("tenant_id, tenants(plano)").maybeSingle(), carregarTermos(supabase)]);
      const estoqueLiberado = temRecurso((perfil?.tenants as unknown as { plano: string } | null)?.plano, "estoque");
      return (
        <div>
          <CatalogoAbas
            cadastrar={<ProdutoForm tenantId={(perfil?.tenant_id as string | undefined) ?? ""} estoqueLiberado={estoqueLiberado} termos={termos} />}
            planilha={<ImportarItens estoqueLiberado={estoqueLiberado} />}
            colar={<Organizador principal />}
          />
          {imp.itens.total > 0 && (
            <p className="mt-4 text-[13px]">
              <b>
                Seus {imp.itens.total} {imp.itens.total === 1 ? "item" : "itens"}
              </b>{" "}
              <span className="text-ink-faint">
                · {imp.itens.total - imp.itens.comFoto} sem foto · {imp.itens.semPreco} sem preço
              </span>{" "}
              <Link href="/catalogo" className="ip-link">
                Ver todos no Catálogo →
              </Link>
            </p>
          )}
        </div>
      );
    }

    case "equipe":
      return <EquipeConteudo />;

    case "vendas":
      return <VendasConteudo />;

    case "persona": {
      const { data: t } = await supabase.from("tenants").select("identidade_assistente, antecedencia_minima_horas").maybeSingle();
      return (
        <AssistantForm
          key={JSON.stringify([t?.identidade_assistente, t?.antecedencia_minima_horas])}
          identidade={t?.identidade_assistente ?? null}
          antecedenciaHoras={t?.antecedencia_minima_horas ?? 0}
          horarioNegocio={imp.horarios ? resumoHorario(imp.horarios) : null}
          linkHorario={linkBloco("horario")}
        />
      );
    }

    case "regras":
      return <RegrasConteudo linkHorario={linkBloco("horario")} />;

    case "base":
      return <GuiaIvva guia={imp.guia} />;

    case "testar":
      return (
        <div>
          <p className="mb-3 text-[13px] text-ink-soft">
            Converse como se fosse um cliente. É o mesmo robô do WhatsApp, com os seus dados de verdade, mas nada é enviado nem gravado. Cada resposta
            mostra de onde ela veio.
          </p>
          <SimuladorChat nomeAssistente={imp.nomeAssistente ?? "Seu robô"} />
        </div>
      );

    case "avisos":
      return <AvisosBloco quemInicial={imp.avisosQuem} aparelhos={imp.aparelhosComAviso} depois={depois} />;

    case "whats":
      return <WhatsAppCartao />;
  }
}

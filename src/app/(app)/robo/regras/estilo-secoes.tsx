"use client";

import Link from "next/link";
import { exemploDoGrupo, GRUPOS, type Estilo, type GrupoId } from "@/lib/estilo-robo";

const CHIP = "rounded-full border px-3 py-1.5 text-[12.5px] font-bold";

/** Um grupo de opções (clicar de novo na opção escolhida desmarca: sem escolha, o robô segue o padrão) com o exemplo ao lado. */
function Grupo({ g, v, mudar }: { g: GrupoId; v: Estilo; mudar: (g: GrupoId, id: string | undefined) => void }) {
  const escolha = v[g];
  const exemplo = exemploDoGrupo(g, escolha);
  return (
    <div className="grid gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0 lg:grid-cols-2">
      <div>
        <p className="mb-1.5 text-[13px] font-bold">{GRUPOS[g].titulo}</p>
        <div className="flex flex-wrap gap-2">
          {GRUPOS[g].opcoes.map((o) => (
            <button key={o.id} type="button" aria-pressed={escolha === o.id} onClick={() => mudar(g, escolha === o.id ? undefined : o.id)} className={`${CHIP} ${escolha === o.id ? "border-purple bg-purple/5 text-purple" : "border-border text-ink hover:border-ink/25"}`}>
              {o.nome}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11.5px] text-ink-faint">{escolha ? "Clique de novo na opção para tirar a escolha." : "Sem escolha: o robô usa o jeito padrão dele."}</p>
      </div>
      <div className="flex flex-col gap-1.5 rounded-[12px] bg-surface-soft p-3">
        <p className="text-[12px] font-bold text-ink-faint">Exemplo{escolha ? "" : " (jeito padrão)"}</p>
        {exemplo.map((m, i) => (
          <div key={i} className={`max-w-[88%] rounded-[10px] border border-border px-3 py-1.5 text-[13px] ${m.de === "robo" ? "self-start bg-surface" : "self-end bg-purple/10"}`}>
            <span className="block text-[11px] font-bold text-ink-faint">{m.de === "robo" ? "Robô" : "Cliente"}</span>
            {m.texto}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Relacionamento, comercial, marketing e pós-venda: cada negócio escolhe o jeito do robô. Nada vem escolhido. */
export default function EstiloSecoes({ v, mudar }: { v: Estilo; mudar: (g: GrupoId, id: string | undefined) => void }) {
  return (
    <>
      <section className="card flex flex-col gap-4 px-5 py-4">
        <div>
          <p className="text-[15px] font-bold">Relacionamento: como o robô chama o cliente</p>
          <p className="text-[12.5px] text-ink-faint">Vale na conversa e no pós-venda. Veja ao lado como fica.</p>
        </div>
        <Grupo g="nome_uso" v={v} mudar={mudar} />
        <Grupo g="tratamento" v={v} mudar={mudar} />
      </section>

      <section className="card flex flex-col gap-4 px-5 py-4">
        <div>
          <p className="text-[15px] font-bold">Comercial: como o robô fecha</p>
          <p className="text-[12.5px] text-ink-faint">O jeito de conduzir a pessoa até a venda ou o agendamento.</p>
        </div>
        <Grupo g="fechamento" v={v} mudar={mudar} />
      </section>

      <section className="card flex flex-col gap-4 px-5 py-4">
        <div>
          <p className="text-[15px] font-bold">Marketing: como o robô fala e explica do produto</p>
          <p className="text-[12.5px] text-ink-faint">
            Quando mandar foto do produto ou vídeo da empresa você escolhe em <Link href="/midias" className="font-bold text-purple">Fotos e vídeos</Link>.
          </p>
        </div>
        <Grupo g="produto_fala" v={v} mudar={mudar} />
        <Grupo g="produto_explica" v={v} mudar={mudar} />
      </section>

      <section className="card flex flex-col gap-4 px-5 py-4">
        <div>
          <p className="text-[15px] font-bold">Pós-venda: o jeito do robô depois da compra</p>
          <p className="text-[12.5px] text-ink-faint">
            Vale para a conversa depois da compra e para o texto padrão do pós-venda. Se você escreveu a sua própria mensagem em <Link href="/campanhas/automacoes" className="font-bold text-purple">Automações</Link>, ela continua valendo.
          </p>
        </div>
        <Grupo g="pos_venda" v={v} mudar={mudar} />
      </section>
    </>
  );
}

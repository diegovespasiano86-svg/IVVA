"use client";

import { useMemo, useState } from "react";
import { TONS_QUEBRA_GELO, UF, type TomQuebraGelo } from "@/lib/quebra-gelo";
import { conversaExemplo } from "@/lib/quebra-gelo-exemplo";

export type EstadoQuebraGelo = { ativo: boolean; mensagens: 1 | 2 | 3; tom: TomQuebraGelo };

const OPCAO = "rounded-full border px-3 py-1.5 text-[12.5px] font-bold";

/** Quebra-gelo: o dono liga, escolhe o jeito e quantas mensagens antes do assunto, e vê um exemplo ao lado. */
export default function QuebraGeloSecao({
  v,
  mudar,
  assistente,
  negocio,
}: {
  v: EstadoQuebraGelo;
  mudar: (m: Partial<EstadoQuebraGelo>) => void;
  assistente: string;
  negocio: string;
}) {
  const [uf, setUf] = useState("MG");
  const exemplo = useMemo(() => conversaExemplo({ nome: assistente, negocio, ativo: v.ativo, mensagens: v.mensagens, tom: v.tom, uf }), [assistente, negocio, v.ativo, v.mensagens, v.tom, uf]);

  return (
    <section className="card px-5 py-4">
      <p className="text-[15px] font-bold">Quebra-gelo: como o robô começa a conversa</p>
      <p className="mb-3 text-[12.5px] text-ink-faint">Em vez de ir direto ao assunto, o robô comenta com carinho de onde a pessoa fala. Veja ao lado como fica.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5 text-[13px] font-semibold has-[:checked]:border-purple has-[:checked]:bg-purple/5">
            <input type="checkbox" name="quebra_gelo_ativo" checked={v.ativo} onChange={(e) => mudar({ ativo: e.target.checked })} className="mt-1 accent-[var(--purple)]" />
            <span>
              Mencionar o estado e fazer uma brincadeira na primeira mensagem
              <span className="block text-[11.5px] font-normal text-ink-faint">Só para números novos. Usa o DDD no WhatsApp e a região no site. É um palpite pelo estado: se errar, o robô acolhe e segue. Desmarcado, o robô começa direto.</span>
            </span>
          </label>
          <div className={`flex flex-col gap-3 ${v.ativo ? "" : "pointer-events-none opacity-50"}`}>
            <div>
              <p className="mb-1 text-[12.5px] font-bold">Jeito do quebra-gelo</p>
              <div className="flex flex-wrap gap-2">
                {TONS_QUEBRA_GELO.map((t) => (
                  <button key={t.id} type="button" aria-pressed={v.tom === t.id} onClick={() => mudar({ tom: t.id })} className={`${OPCAO} ${v.tom === t.id ? "border-purple bg-purple/5 text-purple" : "border-border text-ink hover:border-ink/25"}`}>
                    {t.nome}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-[12.5px] font-bold">Quantas mensagens de quebra-gelo antes de entrar no assunto</p>
              <div className="flex gap-2">
                {([1, 2, 3] as const).map((n) => (
                  <button key={n} type="button" aria-pressed={v.mensagens === n} onClick={() => mudar({ mensagens: n })} className={`${OPCAO} px-4 ${v.mensagens === n ? "border-purple bg-purple/5 text-purple" : "border-border text-ink hover:border-ink/25"}`}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11.5px] text-ink-faint">Se a pessoa já chegar com um pedido, o robô responde ao pedido e faz só um comentário curto. Com reclamação ou urgência, ele pula o quebra-gelo.</p>
          </div>
          <input type="hidden" name="quebra_gelo_msgs" value={v.mensagens} />
          <input type="hidden" name="quebra_gelo_tom" value={v.tom} />
        </div>

        <div className="flex flex-col gap-1.5 rounded-[12px] bg-surface-soft p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-bold text-ink-faint">Assim fica o atendimento</p>
            <label className="flex items-center gap-2 text-[12px] font-semibold text-ink-soft">
              Cliente de
              <select value={uf} onChange={(e) => setUf(e.target.value)} className="select !w-auto !py-1 text-[12.5px]">
                {Object.entries(UF).map(([sigla, l]) => (
                  <option key={sigla} value={sigla}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {exemplo.map((m, i) => (
            <div key={i} className={`max-w-[88%] rounded-[10px] border border-border px-3 py-1.5 text-[13px] ${m.de === "robo" ? "self-start bg-surface" : "self-end bg-purple/10"}`}>
              <span className="block text-[11px] font-bold text-ink-faint">{m.de === "robo" ? "Robô" : "Cliente"}</span>
              {m.texto}
            </div>
          ))}
          <p className="mt-1 text-[11.5px] text-ink-faint">Exemplo ilustrativo. A resposta real é escrita pela IA na hora, com o seu nome, a sua base e o seu tom.</p>
        </div>
      </div>
    </section>
  );
}

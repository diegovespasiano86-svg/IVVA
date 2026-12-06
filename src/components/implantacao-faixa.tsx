import Link from "next/link";
import { Rocket } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { carregarImplantacao } from "@/lib/implantacao";
import { linkBloco } from "@/lib/implantacao-link";

/** Faixa da implantação no topo do ivva Início, só para o dono e só até chegar a 100%. */
export default async function ImplantacaoFaixa() {
  let imp;
  try {
    imp = await carregarImplantacao(await createClient());
  } catch (e) {
    console.error("[implantação] faixa do Início", e instanceof Error ? e.message : e);
    return null;
  }
  const a = imp.atual;
  if (!a) return null;
  const pendentes = imp.etapas.filter((e) => !e.blocos.every((b) => b.feito));
  const feitas = imp.etapas.length - pendentes.length;
  return (
    <section className="ip-inicio-trilha">
      <span className="ip-anel" style={{ "--p": imp.pct, "--t": "92px", width: 92, height: 92 } as React.CSSProperties} role="img" aria-label={`${imp.pct}% do cadastro pronto`}>
        <b>{imp.pct}%</b>
      </span>
      <div className="ip-it-txt">
        <p className="ip-olho-escuro">
          <Rocket size={13} strokeWidth={2.2} /> Implantação · {imp.pct}% do cadastro pronto
        </p>
        <h2>
          {feitas} de {imp.etapas.length} etapas feitas · falta: {pendentes.map((e) => e.titulo).join(", ")}
        </h2>
        <div className="ip-barra">
          <i style={{ width: `${imp.pct}%` }} />
        </div>
        <p className="ip-pct-aviso">⚠️ Até chegar a 100%, o robô pode não responder direito: ele só sabe o que está cadastrado.</p>
        <div className="ip-it-lista">
          {imp.etapas.map((e) => {
            const ok = e.blocos.every((b) => b.feito);
            return (
              <span key={e.n} className={ok ? "ok" : e.n === a.etapa ? "eu" : ""}>
                {ok ? "✓" : e.n} {e.titulo}
              </span>
            );
          })}
        </div>
      </div>
      <Link href={linkBloco(a.k)} className="btn btn-primary btn-md">
        Continuar: {a.titulo} →
      </Link>
    </section>
  );
}

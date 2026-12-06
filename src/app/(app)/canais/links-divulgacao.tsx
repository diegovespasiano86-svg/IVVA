import Link from "next/link";
import { Link2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { origemDoApp } from "@/lib/origem";
import CopiarLink from "../robo/copiar-link";

/** Os links que o cliente usa, lado a lado: robô na web e agenda. (O link do WhatsApp e o QR estão logo acima.) */
export default async function LinksDivulgacao() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("robo_publico_estado");
  const estado = data as { ativo: boolean; codigo: string | null } | null;
  const ativo = !!estado?.ativo && !!estado.codigo;
  const base = ativo ? `${await origemDoApp()}/r/${estado!.codigo}` : null;
  const itens = [
    { titulo: "Robô na web", texto: "O cliente tira dúvidas sem login, só com a sua base de conhecimento.", url: base },
    { titulo: "Agendar sozinho", texto: "O cliente escolhe o serviço e um horário livre.", url: base ? `${base}/agendar` : null },
  ];
  return (
    <section id="links" className="card mb-4 scroll-mt-20 px-5 py-4">
      <p className="flex items-center gap-2 text-[14px] font-bold"><Link2 size={17} className="text-purple" /> Seus outros links para divulgar</p>
      <p className="mb-3 text-[12.5px] text-ink-soft">Os três links do seu negócio ficam aqui: WhatsApp e QR (acima), robô na web e agenda. Use no Instagram, no cartão e na assinatura de e-mail.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {itens.map((i) => (
          <div key={i.titulo} className="rounded-[12px] border border-border px-4 py-3">
            <p className="text-[13.5px] font-extrabold">{i.titulo}</p>
            <p className="text-[12px] text-ink-soft">{i.texto}</p>
            {i.url ? (
              <CopiarLink url={i.url} />
            ) : (
              <p className="mt-1.5 text-[12px] text-ink-faint">
                Link desligado. <Link href="/robo" className="font-bold text-purple">Ligar em Jeito de atender →</Link>
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

import PageHeader from "@/components/page-header";
import { Camera, Mail, MessagesSquare, Plug } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import DivulgarWhatsApp from "./divulgar-whatsapp";
import WhatsAppCartao from "./whatsapp-cartao";
import LinksDivulgacao from "./links-divulgacao";

// As ações desta tela falam com a Meta (conexão do WhatsApp); damos mais tempo que o padrão da Vercel.
export const maxDuration = 60;

const EM_BREVE = [
  { nome: "Instagram", texto: "Atender as mensagens diretas do Instagram com o mesmo robô.", icon: Camera },
  { nome: "Facebook Messenger", texto: "Responder quem chama pela página do Facebook.", icon: MessagesSquare },
  { nome: "E-mail", texto: "Campanhas e avisos por e-mail, no mesmo painel.", icon: Mail },
];


export default async function CanaisPage() {
  const supabase = await createClient();
  const { data: conta } = await supabase.from("whatsapp_accounts").select("display_phone_number, status").maybeSingle();
  const ativo = conta?.status === "ativo";

  return (
    <div>
      <PageHeader icon={Plug} title="WhatsApp e canais" subtitle="Por onde o seu robô conversa com os clientes." />

      <WhatsAppCartao />

      {ativo && conta?.display_phone_number && <DivulgarWhatsApp telefone={conta.display_phone_number} negocio="" />}

      <LinksDivulgacao />

      <h2 className="mb-3 text-[14px] font-extrabold">Outros canais</h2>
      <div className="grid gap-3.5 md:grid-cols-3">
        {EM_BREVE.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.nome} className="card px-5 py-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-soft text-ink-soft">
                  <Icon size={18} />
                </span>
                <span className="badge badge-neutral">Em breve</span>
              </div>
              <p className="text-[13.5px] font-extrabold">{c.nome}</p>
              <p className="mt-0.5 text-[12.5px] text-ink-soft">{c.texto}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

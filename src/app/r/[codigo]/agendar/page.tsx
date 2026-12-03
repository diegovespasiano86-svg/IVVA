import { notFound } from "next/navigation";
import { contextoAgenda } from "./actions";
import Agendar from "./agendar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agende o seu horário", robots: { index: false, follow: false } };

export default async function AgendarPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const ctx = await contextoAgenda(codigo);
  if (!ctx) notFound();
  return (
    <main className="mx-auto flex min-h-screen max-w-[560px] flex-col px-4 py-8">
      <p className="text-[12px] font-bold uppercase tracking-wide text-[#6d5be0]">Agendamento</p>
      <h1 className="text-[22px] font-extrabold">{ctx.negocio}</h1>
      <p className="mt-1 text-[13px] text-[#6b6577]">Escolha o serviço e o horário. Leva menos de um minuto.</p>
      {ctx.servicos.length === 0 ? (
        <p className="mt-6 rounded-xl bg-[#f5efe4] px-4 py-6 text-center text-[13.5px]">Este negócio ainda não abriu horários pelo link. Chame no WhatsApp para agendar.</p>
      ) : (
        <Agendar codigo={codigo} servicos={ctx.servicos} profissionais={ctx.profissionais} />
      )}
      <p className="mt-8 text-center text-[11.5px] text-[#8a8896]">Agendamento com a tecnologia ivva. Seu nome e WhatsApp ficam só com este negócio, para confirmar o horário.</p>
    </main>
  );
}

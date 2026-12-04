import { escolherImportacaoGoogle } from "@/app/(app)/integracoes/google-actions";

const OPCOES = [
  { valor: "bloquear", nome: "Bloquear horários", explica: "Seus compromissos do Google aparecem no calendário como bloqueados e o robô não marca nada em cima." },
  { valor: "mostrar", nome: "Só mostrar", explica: "Os compromissos aparecem no calendário, mas o robô continua oferecendo esses horários." },
  { valor: "nao", nome: "Não trazer", explica: "A ivva só envia os agendamentos para o Google. Nada vem de lá." },
] as const;

/** Escolha do que fazer com o que já está marcado no Google de quem está logado. */
export default function GoogleImportar({ escolha, naAgenda }: { escolha: string; naAgenda: boolean }) {
  const atual = OPCOES.find((o) => o.valor === escolha) ?? OPCOES[0];
  return (
    <div>
      <p className="mb-1.5 text-[12.5px] font-bold">Compromissos que já estão no seu Google</p>
      <form action={escolherImportacaoGoogle} className="flex flex-wrap gap-1.5">
        {OPCOES.map((o) => (
          <button
            key={o.valor}
            type="submit"
            name="importar"
            value={o.valor}
            aria-pressed={o.valor === atual.valor}
            className={`rounded-full border px-3 py-1 text-[12.5px] font-bold ${o.valor === atual.valor ? "border-purple bg-purple/10 text-purple" : "border-border text-ink-soft"}`}
          >
            {o.nome}
          </button>
        ))}
      </form>
      <p className="mt-1.5 text-[12px] text-ink-soft">
        {atual.explica}
        {atual.valor !== "nao" && " Atualiza a cada 5 minutos. A equipe vê apenas “Ocupado”; o nome do compromisso só você vê."}
      </p>
      {atual.valor === "bloquear" && !naAgenda && (
        <p className="mt-1 text-[12px] font-semibold text-coral">
          Para bloquear, você precisa estar na agenda.{" "}
          <a href="/calendario" className="underline underline-offset-2">Clique aqui e depois em “Eu também atendo clientes”</a>.
        </p>
      )}
    </div>
  );
}

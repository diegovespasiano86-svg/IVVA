// Aparece na hora ao abrir a tela, enquanto os dados chegam (nunca fica só o título).
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <div className="skeleton mb-4 h-[84px] !rounded-[20px]" />
      <div className="skeleton h-[180px] !rounded-2xl" />
      <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
        <div className="skeleton h-[160px] !rounded-2xl" />
        <div className="skeleton h-[160px] !rounded-2xl" />
      </div>
    </div>
  );
}

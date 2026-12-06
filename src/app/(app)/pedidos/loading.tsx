// Aparece na hora ao abrir a tela, enquanto os dados chegam (nunca fica só o título).
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <div className="skeleton mb-4 h-[84px] !rounded-[20px]" />
      <div className="skeleton mb-3.5 h-[64px] !rounded-2xl" />
      <div className="grid gap-3.5 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[150px] !rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

// Aparece na hora ao abrir a tela, enquanto os dados chegam (nunca fica só o título).
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <div className="skeleton mb-4 h-[84px] !rounded-[20px]" />
      <div className="grid gap-3.5 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-[170px] !rounded-2xl" />
        ))}
      </div>
      <div className="skeleton mt-4 h-[220px] !rounded-2xl" />
    </div>
  );
}

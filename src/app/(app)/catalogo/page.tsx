import { redirect } from "next/navigation";
import CatalogoVisao from "./visao";

export default async function CatalogoPage(props: { searchParams: Promise<{ tipo?: string; aba?: string }> }) {
  const { aba } = await props.searchParams;
  // Links antigos de estoque agora vivem na Gestão de estoque.
  if (aba === "movimentos" || aba === "analise") redirect(`/estoque?aba=${aba}`);
  return <CatalogoVisao searchParams={props.searchParams} modo="catalogo" />;
}

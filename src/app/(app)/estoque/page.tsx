import CatalogoVisao from "../catalogo/visao";

export default function EstoquePage(props: { searchParams: Promise<{ tipo?: string; aba?: string }> }) {
  return <CatalogoVisao searchParams={props.searchParams} modo="estoque" />;
}

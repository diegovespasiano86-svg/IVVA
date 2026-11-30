import { redirect } from "next/navigation";

/** Endereço antigo: tudo da conta agora fica em Minha assinatura (a equipe, em Equipe). */
export default async function ContaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = new URLSearchParams(Object.entries(await searchParams).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  redirect(`/assinatura${q ? `?${q}` : ""}`);
}

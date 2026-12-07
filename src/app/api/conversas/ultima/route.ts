import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Última mensagem que um cliente mandou, para o som de "mensagem nova" no topo. Só lê; a segurança por negócio vem das regras da tabela.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ id: null }, { status: 401 });
  const { data } = await supabase
    .from("messages")
    .select("id, created_at")
    .eq("remetente", "contato")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return NextResponse.json({ id: data?.id ?? null, em: data?.created_at ?? null }, { headers: { "cache-control": "no-store" } });
}

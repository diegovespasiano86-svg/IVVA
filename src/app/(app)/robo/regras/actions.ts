"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { EVENTOS_FUNIL } from "@/lib/funil-eventos";
import type { Mais } from "./mais";
import { FATOR, type UnidadeRetorno } from "@/lib/regra-retorno";
import { pode } from "@/lib/permissoes";
import { lerEstilo } from "@/lib/estilo-robo";

export async function salvarRegras(_prev: string | undefined, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Sessão expirada, faça login de novo.";
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  if (!perfil || !pode(perfil, "robo")) return "Só o dono do negócio pode mudar as regras.";

  const fator = FATOR[String(formData.get("volta_unidade")) as UnidadeRetorno] ?? 1;
  const n = Math.round(Number(formData.get("volta_n")) || 30);
  const marcado = (campo: string) => formData.get(campo) === "on";

  let mais: Partial<Mais>;
  try {
    mais = JSON.parse(String(formData.get("mais")));
  } catch {
    return "Não consegui ler as escolhas. Atualize a página.";
  }
  const entre = (v: unknown, min: number, max: number, padrao: number) => Math.min(max, Math.max(min, Math.round(Number(v) || padrao)));
  const texto = (v: unknown) => String(v ?? "").trim().slice(0, 500) || null;
  const hora = (v: unknown, padrao: string) => (/^\d{2}:\d{2}$/.test(String(v)) ? String(v) : padrao);
  const dias = (Array.isArray(mais.atende_dias) ? mais.atende_dias : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (mais.atende_modo !== "sempre" && dias.length === 0) return "Marque pelo menos um dia no horário do robô.";
  const resgateDe = entre(mais.resgate_de, 0, 23, 8);
  const resgateAte = entre(mais.resgate_ate, 1, 24, 20);
  if (resgateAte <= resgateDe) return "No resgate, a hora final precisa ser depois da inicial.";

  // Quebra-gelo: mora na identidade do robô (junto do nome e do tom). Mescla sem apagar o resto.
  const qgTom = ["caloroso", "animado", "discreto", "formal", "humorado"].includes(String(formData.get("quebra_gelo_tom"))) ? String(formData.get("quebra_gelo_tom")) : "caloroso";
  const qgMsgs = [1, 2, 3].includes(Number(formData.get("quebra_gelo_msgs"))) ? Number(formData.get("quebra_gelo_msgs")) : 1;
  let estilo = {};
  try {
    estilo = lerEstilo(JSON.parse(String(formData.get("estilo") ?? "{}")));
  } catch {
    return "Não consegui ler as escolhas. Atualize a página.";
  }
  const { data: tenantAtual } = await supabase.from("tenants").select("identidade_assistente").eq("id", perfil.tenant_id).maybeSingle();
  const { error: erroQg } = await supabase
    .from("tenants")
    .update({ identidade_assistente: { ...((tenantAtual?.identidade_assistente as object | null) ?? {}), quebra_gelo: { ativo: marcado("quebra_gelo_ativo"), mensagens: qgMsgs, tom: qgTom }, estilo } })
    .eq("id", perfil.tenant_id);
  if (erroQg) return "Não consegui salvar. Tente de novo.";

  const { error } = await supabase.from("bot_settings").upsert(
    {
      tenant_id: perfil.tenant_id,
      volta_modo: formData.get("volta_modo") === "tempo" ? "tempo" : "manual",
      volta_minutos: Math.min(43200, Math.max(1, n * fator)),
      coletar_nome: marcado("coletar_nome"),
      coletar_origem: marcado("coletar_origem"),
      pedir_email_primeiro_contato: marcado("pedir_email"),
      pedir_instagram_primeiro_contato: marcado("pedir_instagram"),
      usa_empresa: marcado("usa_empresa"),
      funil_regras: marcado("funil_ativo")
        ? Object.fromEntries(EVENTOS_FUNIL.map((e) => [e.id, String(formData.get(`funil_${e.id}`) ?? "")]))
        : null,
      atende_modo: mais.atende_modo === "fora" || mais.atende_modo === "dentro" ? mais.atende_modo : "sempre",
      atende_de: hora(mais.atende_de, "09:00"),
      atende_ate: hora(mais.atende_ate, "19:00"),
      atende_dias: dias,
      atende_aviso: texto(mais.atende_aviso),
      chama_reclama: Boolean(mais.chama_reclama),
      chama_desconto: Boolean(mais.chama_desconto),
      chama_naosabe: Boolean(mais.chama_naosabe),
      chama_palavras: texto(mais.chama_palavras),
      nunca_voltar_reclamacao: Boolean(mais.nunca_voltar_reclamacao),
      recuperar_conversa_ativo: Boolean(mais.resgate_ativo),
      resgate_escopo: mais.resgate_escopo === "qualquer" ? "qualquer" : "proposta",
      resgate_toques: mais.resgate_toques === 1 ? 1 : 2,
      recuperar_conversa_primeiro_toque_min: entre(mais.resgate_min, 5, 1200, 45),
      resgate_segundo_horas: entre(mais.resgate_segundo_horas, 2, 23, 20),
      resgate_de: resgateDe,
      resgate_ate: resgateAte,
      resgate_texto: texto(mais.resgate_texto),
      enc_ativo: Boolean(mais.enc_ativo),
      enc_perguntar_min: entre(mais.enc_perguntar_min, 15, 1200, 60),
      enc_aviso_horas: entre(mais.enc_aviso_horas, 12, 23, 21),
      enc_observar_min: entre(mais.enc_observar_min, 5, 240, 15),
      enc_lembrete_ativo: mais.enc_lembrete_ativo !== false,
      enc_lembrete_horas: entre(mais.enc_lembrete_horas, 2, 22, 8),
      silencio_de: entre(mais.silencio_de, 0, 23, 22),
      silencio_ate: entre(mais.silencio_ate, 0, 23, 7),
      banner_espera_min: entre(mais.banner_espera_min, 0, 1440, 0),
      volta_ocioso_horas: mais.ocioso_ativo ? entre(mais.ocioso_horas, 1, 168, 6) : null,
      banner_precisam: mais.banner_precisam !== false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id" },
  );
  if (error) return "Não consegui salvar. Tente de novo.";

  revalidatePath("/robo/regras");
  revalidatePath("/robo");
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/crm");
  return "ok";
}

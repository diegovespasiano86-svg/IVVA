"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { sendWhatsAppArquivo, sendWhatsAppText } from "@/lib/whatsapp";
import { BUCKET_ANEXOS, MAX_ANEXO, ROTULO_ANEXO, type Anexo } from "@/lib/anexos";
import { sugerirFatoConhecimento } from "@/lib/sugestao-conhecimento";
import { janelaAberta, AVISO_JANELA } from "@/lib/janela-whatsapp";
import { filtroContatosDoProfissional } from "@/lib/escopo-profissional";
import { pode } from "@/lib/permissoes";

export async function responderConversa(
  _prevState: { erro: string | null },
  formData: FormData,
) {
  const conversationId = String(formData.get("conversation_id") ?? "");
  const conteudo = String(formData.get("conteudo") ?? "").trim().slice(0, 4000);

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conversationId) || !conteudo) {
    return { erro: "Preencha a mensagem." };
  }

  const supabase = await createClient();

  // O telefone vem da PRÓPRIA conversa (a RLS garante que é do seu negócio).
  // Nunca do formulário: senão qualquer usuário mandaria mensagem pelo número
  // do negócio para qualquer telefone.
  const { data: conversa } = await supabase
    .from("conversations")
    .select("id, status, contact_id, contacts(telefone)")
    .eq("id", conversationId)
    .maybeSingle();
  const telefone = (conversa?.contacts as unknown as { telefone: string } | null)?.telefone;
  if (!conversa || !telefone) return { erro: "Conversa não encontrada." };
  if (conversa.status === "encerrada") return { erro: "Essa conversa já foi encerrada." };
  if (!(await janelaAberta(supabase, conversa.contact_id))) return { erro: AVISO_JANELA };

  // O token só sai do banco para o SERVIDOR: a função exige o segredo interno e a
  // sessão do usuário define o negócio (não dá para pedir o token de outro).
  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!secret) return { erro: "Configuração do servidor incompleta. Fale com a gente." };
  const { data: contas } = await supabase.rpc("whatsapp_conta_atual_srv", { p_secret: secret });
  const conta = contas?.[0];

  if (!conta) {
    return { erro: "WhatsApp ainda não conectado. Vá em Conta e assinatura." };
  }

  try {
    await sendWhatsAppText(
      { phoneNumberId: conta.phone_number_id, token: conta.access_token },
      telefone,
      conteudo,
    );
  } catch (err) {
    return {
      erro:
        err instanceof Error
          ? err.message
          : "Falha ao enviar pelo WhatsApp.",
    };
  }

  await supabase.from("messages").insert({
    conversation_id: conversationId,
    remetente: "humano",
    conteudo,
  });

  await supabase
    .from("conversations")
    .update({ status: "humano", humano_ultima_em: new Date().toISOString() })
    .eq("id", conversationId);

  revalidatePath("/conversas");
  revalidatePath(`/conversas/${conversationId}`);
  revalidatePath("/sac");
  return { erro: null };
}

// Envia um arquivo que o navegador acabou de guardar na pasta do próprio negócio.
export async function enviarAnexo(dados: {
  conversationId: string;
  anexo: Anexo;
  legenda: string;
}): Promise<{ erro: string | null }> {
  const { conversationId, anexo } = dados;
  const legenda = String(dados.legenda ?? "").trim().slice(0, 1024);
  const nome = String(anexo?.nome ?? "arquivo").slice(0, 200);
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return { erro: "Conversa não encontrada." };
  if (!["foto", "video", "documento"].includes(anexo?.tipo) || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(anexo?.path ?? "")) {
    return { erro: "Arquivo inválido." };
  }

  const supabase = await createClient();
  // Telefone e negócio vêm da PRÓPRIA conversa (a RLS garante que é a sua).
  const { data: conversa } = await supabase
    .from("conversations")
    .select("id, status, tenant_id, contact_id, contacts(telefone)")
    .eq("id", conversationId)
    .maybeSingle();
  const telefone = (conversa?.contacts as unknown as { telefone: string } | null)?.telefone;
  if (!conversa || !telefone) return { erro: "Conversa não encontrada." };
  if (conversa.status === "encerrada") return { erro: "Essa conversa já foi encerrada." };
  if (!(await janelaAberta(supabase, conversa.contact_id))) return { erro: AVISO_JANELA };
  if (!anexo.path.startsWith(`${conversa.tenant_id}/`)) return { erro: "Arquivo inválido." };

  // Tamanho e tipo conferidos no arquivo realmente guardado, não no que o navegador diz.
  const arquivos = supabase.storage.from(BUCKET_ANEXOS);
  const { data: info } = await arquivos.info(anexo.path);
  if (!info || !info.size || info.size > MAX_ANEXO) return { erro: "Não encontrei o arquivo. Tente anexar de novo." };
  const { data: link } = await arquivos.createSignedUrl(anexo.path, 3600);
  if (!link) return { erro: "Não consegui preparar o arquivo para envio." };

  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!secret) return { erro: "Configuração do servidor incompleta. Fale com a gente." };
  const { data: contas } = await supabase.rpc("whatsapp_conta_atual_srv", { p_secret: secret });
  const conta = contas?.[0];
  if (!conta) return { erro: "WhatsApp ainda não conectado. Vá em Conta e assinatura." };

  let waId: string | null = null;
  try {
    const r = await sendWhatsAppArquivo(
      { phoneNumberId: conta.phone_number_id, token: conta.access_token },
      telefone,
      anexo.tipo,
      link.signedUrl,
      { legenda, nome },
    );
    waId = r.messages?.[0]?.id ?? null;
  } catch (err) {
    return { erro: err instanceof Error ? err.message : "Falha ao enviar pelo WhatsApp." };
  }

  const { error } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    remetente: "humano",
    conteudo: legenda || ROTULO_ANEXO[anexo.tipo],
    wa_message_id: waId,
    anexo: { tipo: anexo.tipo, path: anexo.path, nome, mime: info.contentType ?? anexo.mime, tamanho: info.size },
  });
  if (error) console.error("[conversas] anexo enviado, mas não registrado", error);

  await supabase
    .from("conversations")
    .update({ status: "humano", humano_ultima_em: new Date().toISOString() })
    .eq("id", conversationId);

  revalidatePath("/conversas");
  revalidatePath(`/conversas/${conversationId}`);
  revalidatePath("/sac");
  return { erro: null };
}

export async function encerrarConversa(formData: FormData) {
  const conversationId = String(formData.get("conversation_id") ?? "");
  if (!conversationId) return;

  const supabase = await createClient();

  const { data: conversa } = await supabase
    .from("conversations")
    .select("tenant_id, handoff_motivo")
    .eq("id", conversationId)
    .maybeSingle();

  await supabase
    .from("conversations")
    .update({ status: "encerrada", handoff_em: null })
    .eq("id", conversationId);

  // Só tenta aprender quando o ticket veio de um handoff de verdade (robô
  // pediu ajuda) — encerrar uma conversa qualquer não gera sugestão.
  // Falha aqui nunca impede o encerramento, que já aconteceu acima.
  if (conversa?.handoff_motivo) {
    try {
      await gerarSugestaoDaConversa(supabase, conversationId, conversa.tenant_id);
    } catch (err) {
      console.error("[conversas] falha ao gerar sugestão de conhecimento", err);
    }
  }

  revalidatePath("/conversas");
  revalidatePath(`/conversas/${conversationId}`);
  revalidatePath("/sac");
}

async function gerarSugestaoDaConversa(
  supabase: Awaited<ReturnType<typeof createClient>>,
  conversationId: string,
  tenantId: string,
) {
  const { data: mensagens } = await supabase
    .from("messages")
    .select("remetente, conteudo, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(40);

  const semHumano = !(mensagens ?? []).some((m) => m.remetente === "humano");
  if (semHumano) return; // ninguém respondeu ainda — nada pra aprender

  const transcript = (mensagens ?? [])
    .map((m) => {
      const quem = m.remetente === "contato" ? "Cliente" : m.remetente === "humano" ? "Atendente" : "Robô";
      return `${quem}: ${m.conteudo}`;
    })
    .join("\n");

  const sugestao = await sugerirFatoConhecimento(transcript);
  if (!sugestao?.temFato || !sugestao.fato) return;

  await supabase.from("knowledge_base_sugestoes").insert({
    tenant_id: tenantId,
    conversation_id: conversationId,
    pergunta_cliente: sugestao.perguntaCliente || null,
    conteudo_sugerido: sugestao.fato,
  });
}

// Devolve a conversa pro robô — usado quando a IA pediu handoff (ou um
// humano assumiu) e o dono quer que o bot volte a responder sozinho, sem
// precisar mexer no banco na mão.
export async function restaurarBot(formData: FormData) {
  const conversationId = String(formData.get("conversation_id") ?? "");
  if (!conversationId) return;

  const supabase = await createClient();
  const { data: conversa } = await supabase
    .from("conversations")
    .update({ status: "bot", handoff_motivo: null, handoff_em: null, reclamacao: false })
    .eq("id", conversationId)
    .neq("status", "encerrada")
    .select("contact_id")
    .maybeSingle();
  // Passar ao robô também tira "só humano", silêncio e estrela do cliente; senão o robô seguiria mudo.
  if (conversa) {
    await supabase
      .from("contacts")
      .update({ robo_modo: "atende", robo_silenciado_ate: null, favorito: false })
      .eq("id", conversa.contact_id)
      .or("robo_modo.neq.atende,robo_silenciado_ate.not.is.null,favorito.is.true");
  }

  revalidatePath("/conversas");
  revalidatePath(`/conversas/${conversationId}`);
  revalidatePath("/sac");
}

// A pessoa assume a conversa pela chave "Você | Robô".
export async function assumirConversa(formData: FormData) {
  const conversationId = String(formData.get("conversation_id") ?? "");
  if (!conversationId) return;

  const supabase = await createClient();
  const agora = new Date().toISOString();
  await supabase
    .from("conversations")
    .update({ status: "humano", handoff_motivo: "Assumida pelo atendente", handoff_em: agora, humano_ultima_em: agora })
    .eq("id", conversationId)
    .eq("status", "bot");

  revalidatePath("/conversas");
  revalidatePath(`/conversas/${conversationId}`);
  revalidatePath("/sac");
}

// ---- Modo "sugerir e aprovar" ------------------------------------------------
// O robô deixa a resposta como rascunho; ela só vai ao cliente quando o dono aprova (podendo editar).
// A conversa continua com o robô (não vira atendimento humano), então o próximo rascunho vem sozinho.

export async function aprovarRascunho(
  _prev: { erro: string | null },
  formData: FormData,
): Promise<{ erro: string | null }> {
  const rascunhoId = String(formData.get("rascunho_id") ?? "");
  const conteudo = String(formData.get("conteudo") ?? "").trim().slice(0, 4000);
  if (!/^[0-9a-f-]{36}$/i.test(rascunhoId) || !conteudo) return { erro: "Escreva a mensagem antes de enviar." };

  const supabase = await createClient();
  const { data: r } = await supabase
    .from("conversation_rascunhos")
    .select("id, status, fontes, conversation_id, conversations(status, contacts(telefone))")
    .eq("id", rascunhoId)
    .maybeSingle();
  if (!r || r.status !== "pendente") return { erro: "Esse rascunho não está mais disponível." };
  const conv = r.conversations as unknown as { status: string; contacts: { telefone: string } | null } | null;
  const telefone = conv?.contacts?.telefone;
  if (!telefone) return { erro: "Conversa não encontrada." };
  if (conv?.status === "encerrada") return { erro: "Essa conversa já foi encerrada." };

  const secret = process.env.WHATSAPP_WEBHOOK_INTERNAL_SECRET;
  if (!secret) return { erro: "Configuração do servidor incompleta. Fale com a gente." };
  const { data: contas } = await supabase.rpc("whatsapp_conta_atual_srv", { p_secret: secret });
  const conta = contas?.[0];
  if (!conta) return { erro: "WhatsApp ainda não conectado. Vá em Conta e assinatura." };

  try {
    await sendWhatsAppText({ phoneNumberId: conta.phone_number_id, token: conta.access_token }, telefone, conteudo);
  } catch (err) {
    return { erro: err instanceof Error ? err.message : "Falha ao enviar pelo WhatsApp." };
  }

  await supabase.from("messages").insert({
    conversation_id: r.conversation_id,
    remetente: "bot",
    conteudo,
    fontes: Array.isArray(r.fontes) && r.fontes.length > 0 ? r.fontes : null,
  });
  await supabase.from("conversation_rascunhos").update({ status: "enviado" }).eq("id", rascunhoId);

  revalidatePath("/conversas");
  revalidatePath(`/conversas/${r.conversation_id}`);
  return { erro: null };
}

export async function descartarRascunho(formData: FormData) {
  const rascunhoId = String(formData.get("rascunho_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(rascunhoId)) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("conversation_rascunhos")
    .update({ status: "descartado" })
    .eq("id", rascunhoId)
    .eq("status", "pendente")
    .select("conversation_id")
    .maybeSingle();
  if (data) revalidatePath(`/conversas/${data.conversation_id}`);
}

// ---- Lista de contatos da caixa ----------------------------------------------

export type ContatoCaixa = { id: string; nome: string; telefone: string };

/** Quem a pessoa pode ver: profissional enxerga só a própria base, como no Funil. */
async function meusContatos() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes, professional_id").eq("id", user.id).maybeSingle();
  if (!perfil) return null;
  const veTodos = pode(perfil, "equipe", "ver");
  const filtro = !veTodos && perfil.professional_id ? await filtroContatosDoProfissional(supabase, perfil.professional_id) : null;
  return { supabase, tenantId: perfil.tenant_id as string, veTodos, filtro };
}

export async function listarContatosCaixa(): Promise<ContatoCaixa[]> {
  const ctx = await meusContatos();
  if (!ctx || (!ctx.veTodos && !ctx.filtro)) return [];
  const todos: ContatoCaixa[] = [];
  // O banco devolve no máximo 1.000 por vez.
  for (let de = 0; de < 10000; de += 1000) {
    let consulta = ctx.supabase.from("contacts").select("id, nome, telefone").eq("tenant_id", ctx.tenantId);
    if (ctx.filtro) consulta = consulta.or(ctx.filtro);
    const { data } = await consulta.order("nome").order("id").range(de, de + 999);
    todos.push(...((data ?? []) as ContatoCaixa[]));
    if (!data || data.length < 1000) break;
  }
  return todos;
}

/** Abre a conversa em andamento com o contato; se não houver, cria uma vazia. */
export async function abrirConversa(contactId: string): Promise<{ id?: string; erro?: string }> {
  const falha = { erro: "Não consegui abrir a conversa. Tente de novo." };
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) return falha;
  const ctx = await meusContatos();
  if (!ctx || (!ctx.veTodos && !ctx.filtro)) return falha;

  let consulta = ctx.supabase.from("contacts").select("id").eq("tenant_id", ctx.tenantId).eq("id", contactId);
  if (ctx.filtro) consulta = consulta.or(ctx.filtro);
  const { data: contato } = await consulta.maybeSingle();
  if (!contato) return falha;

  const { data: aberta } = await ctx.supabase
    .from("conversations")
    .select("id")
    .eq("contact_id", contactId)
    .neq("status", "encerrada")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (aberta) return { id: aberta.id };

  // Nasce como "bot": vazia, não entra em "Precisam de você". Quando a equipe envia, passa a ser da equipe.
  const { data: nova } = await ctx.supabase
    .from("conversations")
    .insert({ tenant_id: ctx.tenantId, contact_id: contactId })
    .select("id")
    .single();
  if (!nova) return falha;
  revalidatePath("/conversas");
  return { id: nova.id };
}

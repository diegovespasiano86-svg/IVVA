"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { organizarInformacoes } from "@/lib/organizador";
import { chaveTexto, ehExemploGenerico, MAX_TEXTO_ORGANIZAR, normalizarPlano, totalDoPlano, type Plano } from "@/lib/organizador-plano";
import { bloqueioNovoProfissional } from "@/lib/limite-profissionais";
import { importarItens } from "../catalogo/importar-actions";
import { pode } from "@/lib/permissoes";

// Limite do envio de formulário (ver next.config.ts) com folga para o restante do formulário.
const TAMANHO_MAX = 4 * 1024 * 1024 - 50_000;

type Sb = Awaited<ReturnType<typeof createClient>>;

// O negócio SEMPRE vem da sessão; só o dono muda o que o robô sabe.
async function dono(supabase: Sb): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from("users").select("tenant_id, role, permissoes").eq("id", user.id).maybeSingle();
  return pode(perfil, "robo") ? (perfil?.tenant_id ?? null) : null;
}

/** Tira o texto corrido da base (o robô deixa de ler), guardando uma cópia para baixar. */
async function arquivarTextoCorrido(supabase: Sb, tenantId: string, id: string): Promise<string | null> {
  const falhou = "Não consegui tirar o texto corrido da base. Ele continua lá.";
  const { data: original, error } = await supabase.from("knowledge_base").select("conteudo").eq("id", id).eq("tenant_id", tenantId).maybeSingle();
  if (error) return falhou;
  if (!original) return null;

  const buffer = Buffer.from(original.conteudo, "utf-8");
  const nome = `Texto original organizado ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }).replaceAll("/", "-")}.txt`;
  const storagePath = `${tenantId}/${crypto.randomUUID()}-texto-original.txt`;
  const envio = await supabase.storage.from("base-conhecimento").upload(storagePath, buffer, { contentType: "text/plain" });
  if (envio.error) {
    console.error("[organizar] cópia do texto", envio.error.message);
    return falhou;
  }
  const registro = await supabase
    .from("knowledge_files")
    .insert({ tenant_id: tenantId, nome_arquivo: nome, storage_path: storagePath, tamanho_bytes: buffer.length, status: "processado", erro: null });
  if (registro.error) {
    console.error("[organizar] registro da cópia", registro.error.message);
    return falhou;
  }
  const apagado = await supabase.from("knowledge_base").delete().eq("id", id).eq("tenant_id", tenantId);
  return apagado.error ? falhou : null;
}

export type LeituraState = { plano: Plano | null; erro: string | null; aviso: string | null; arquivoId: string | null };

const falha = (erro: string): LeituraState => ({ plano: null, erro, aviso: null, arquivoId: null });

/** Lê texto e/ou arquivo e devolve o que entendeu PARA REVISÃO. Não altera nada na configuração. */
export async function lerInformacoes(formData: FormData): Promise<LeituraState> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return falha("Só o dono do negócio pode configurar o robô.");

  let texto = String(formData.get("texto") ?? "").trim();
  const pergunta = String(formData.get("pergunta") ?? "").slice(0, 300);
  const arquivo = formData.get("arquivo");
  const temArquivo = arquivo instanceof File && arquivo.size > 0;
  if (!texto && !temArquivo) return falha("Cole um texto ou escolha um arquivo.");

  let pdfBase64: string | undefined;
  let arquivoId: string | null = null;
  try {
    if (temArquivo) {
      if (arquivo.size > TAMANHO_MAX) return falha("Arquivo grande demais (máximo 4 MB). Divida em partes ou cole o texto.");
      const nome = arquivo.name.toLowerCase();
      if (nome.endsWith(".doc")) return falha("Arquivo .doc (Word antigo) não é aceito. Salve como .docx ou PDF e envie de novo.");
      const buffer = Buffer.from(await arquivo.arrayBuffer());

      if (nome.endsWith(".pdf")) pdfBase64 = buffer.toString("base64");
      else if (nome.endsWith(".docx")) {
        const mammoth = await import("mammoth");
        texto = [texto, (await mammoth.extractRawText({ buffer })).value].filter(Boolean).join("\n\n");
      } else if (nome.endsWith(".txt") || nome.endsWith(".csv") || nome.endsWith(".md")) {
        texto = [texto, buffer.toString("utf-8")].filter(Boolean).join("\n\n");
      } else return falha("Formato não aceito. Envie PDF, Word (.docx), .txt ou .csv.");

      // O arquivo original fica na lista de enviados, mesmo que a leitura falhe depois.
      const storagePath = `${tenantId}/${crypto.randomUUID()}-${arquivo.name.replace(/[^\w.\-]+/g, "_")}`;
      await supabase.storage.from("base-conhecimento").upload(storagePath, buffer, { contentType: arquivo.type || "application/octet-stream" });
      const { data } = await supabase
        .from("knowledge_files")
        .insert({ tenant_id: tenantId, nome_arquivo: arquivo.name, storage_path: storagePath, tamanho_bytes: arquivo.size, status: "processado", erro: null })
        .select("id")
        .single();
      arquivoId = data?.id ?? null;
    }

    if (texto.length > MAX_TEXTO_ORGANIZAR) {
      return falha(`Texto muito grande (${texto.length.toLocaleString("pt-BR")} caracteres). Envie em partes de até ${MAX_TEXTO_ORGANIZAR.toLocaleString("pt-BR")}.`);
    }

    const { data: liberado } = await supabase.rpc("ia_registrar_uso", { p_tipo: "organizar_informacoes", p_limite: 40 });
    if (liberado !== true) return falha("Você atingiu o limite diário desta função. Tente amanhã.");

    const { plano, truncado } = await organizarInformacoes({ texto, pdfBase64, pergunta: pergunta || undefined });
    if (totalDoPlano(plano) === 0) {
      return {
        ...falha("Não encontrei informações do negócio nesse conteúdo. Escreva com um pouco mais de detalhe."),
        plano: plano.naoPreenchido.length ? plano : null,
      };
    }
    return {
      plano,
      erro: null,
      aviso: truncado ? "O conteúdo era muito longo e a leitura parou antes do fim. Revise e envie o que faltou separado." : null,
      arquivoId,
    };
  } catch (e) {
    console.error("[organizar] falha na leitura", tenantId, e);
    return falha("Não consegui ler agora. Seu texto continua aí: tente de novo em instantes.");
  }
}

export type ResultadoAplicacao = { feitos: string[]; problemas: string[] };

export type OpcoesAplicacao = {
  arquivoId?: string | null;
  /** Texto corrido que deu origem a esta organização: sai da base quando tudo for salvo. */
  substituirId?: string | null;
  /** Decisões da auditoria: versões antigas que saem e preços que mudam. */
  retirarIds?: string[];
  retirarRegras?: string[];
  precos?: { id: string; preco: number }[];
};

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Grava o que o dono aprovou na revisão. Cada parte é independente: uma falha não derruba as outras. */
export async function aplicarInformacoes(bruto: unknown, opcoes: OpcoesAplicacao): Promise<ResultadoAplicacao> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return { feitos: [], problemas: ["Só o dono do negócio pode configurar o robô."] };

  const p = normalizarPlano(bruto);
  const feitos: string[] = [];
  const problemas: string[] = [];

  // 1. Personalidade e regras (soma às regras que já existem, sem repetir).
  const a = p.assistente;
  if (a.nome || a.tom || a.horarioHumano || p.regras.length) {
    const { data: t } = await supabase.from("tenants").select("identidade_assistente").eq("id", tenantId).maybeSingle();
    const atual = (t?.identidade_assistente ?? {}) as { regras?: string[] } & Record<string, unknown>;
    const sair = new Set(opcoes.retirarRegras ?? []);
    const antigas = (atual.regras ?? []).filter((r) => !sair.has(chaveTexto(r)));
    const jaTem = new Set(antigas.map(chaveTexto));
    const novas = p.regras.filter((r) => !jaTem.has(chaveTexto(r)));
    const { error } = await supabase
      .from("tenants")
      .update({
        identidade_assistente: {
          ...atual,
          ...(a.nome ? { nome_assistente: a.nome } : {}),
          ...(a.tom ? { tom: a.tom } : {}),
          ...(a.horarioHumano ? { horario_atendimento: a.horarioHumano } : {}),
          regras: [...antigas, ...novas],
        },
      })
      .eq("id", tenantId);
    if (error) {
      console.error("[organizar] personalidade", error.message);
      problemas.push("Não consegui salvar a personalidade e as regras.");
    } else {
      if (a.nome || a.tom || a.horarioHumano) feitos.push("Personalidade do atendimento");
      if (novas.length) feitos.push(plural(novas.length, "regra nova", "regras novas"));
    }
  }

  if (a.antecedenciaHoras !== null) {
    const { error } = await supabase.from("tenants").update({ antecedencia_minima_horas: a.antecedenciaHoras }).eq("id", tenantId);
    if (error) problemas.push("Não consegui salvar a antecedência mínima.");
    else feitos.push(`Antecedência mínima: ${a.antecedenciaHoras} h`);
  }

  // 2. Horário da agenda.
  if (p.horarios.length) {
    const semana = Object.fromEntries(p.horarios.map((h) => [String(h.dia), { abre: h.abre, fecha: h.fecha }]));
    const { error } = await supabase
      .from("tenants")
      .update({
        horarios_semana: semana,
        horario_abertura: `${p.horarios.map((h) => h.abre).sort()[0]}:00`,
        horario_fechamento: `${p.horarios.map((h) => h.fecha).sort().reverse()[0]}:00`,
        dias_funcionamento: p.horarios.map((h) => h.dia),
      })
      .eq("id", tenantId);
    if (error) {
      console.error("[organizar] horários", error.message);
      problemas.push("Não consegui salvar o horário de funcionamento.");
    } else feitos.push(`Horário de funcionamento (${plural(p.horarios.length, "dia", "dias")})`);
  }

  // 3. Catálogo: só entra com preço definido (item sem preço o robô cotaria como R$ 0).
  const comPreco = p.itens.filter((i) => i.preco !== null);
  if (comPreco.length) {
    const r = await importarItens(
      comPreco.map((i) => ({ nome: i.nome, tipo: i.tipo === "servico" ? "servico" : "venda", categoria: i.categoria, preco: String(i.preco), duracao: i.duracao ? String(i.duracao) : "" })),
    );
    if (!r.ok) problemas.push(r.erro ?? "Não consegui cadastrar o catálogo.");
    else {
      if (r.inseridos) feitos.push(plural(r.inseridos, "item no catálogo", "itens no catálogo"));
      if (r.jaExistiam) feitos.push(plural(r.jaExistiam, "item que já estava no catálogo", "itens que já estavam no catálogo"));
    }
  }

  // Preços que o dono mandou trocar na auditoria.
  let precosTrocados = 0;
  for (const { id, preco } of (opcoes.precos ?? []).slice(0, 300)) {
    if (!(preco > 0 && preco <= 1_000_000)) continue;
    const { error } = await supabase.from("products").update({ preco }).eq("id", id).eq("tenant_id", tenantId);
    if (error) problemas.push("Não consegui atualizar um preço no catálogo.");
    else precosTrocados++;
  }
  if (precosTrocados) feitos.push(plural(precosTrocados, "preço atualizado", "preços atualizados"));

  // 4. Equipe (respeita o limite de calendários do plano).
  if (p.equipe.length) {
    const { data: existentes } = await supabase.from("professionals").select("nome");
    const jaTem = new Set((existentes ?? []).map((e) => chaveTexto(e.nome)));
    let criados = 0;
    for (const nome of p.equipe.filter((n) => !jaTem.has(chaveTexto(n)))) {
      const bloqueio = await bloqueioNovoProfissional(supabase, tenantId);
      if (bloqueio) {
        problemas.push(bloqueio);
        break;
      }
      const { error } = await supabase.from("professionals").insert({ tenant_id: tenantId, nome, comissao_pct: 0 });
      if (error) problemas.push(`Não consegui cadastrar ${nome} na agenda.`);
      else criados++;
    }
    if (criados) feitos.push(plural(criados, "pessoa na agenda", "pessoas na agenda"));
  }

  // 5. Base de conhecimento: os fatos, mais os itens sem preço para o robô saber que existem.
  const novosFatos = [
    ...p.fatos,
    ...p.itens.filter((i) => i.preco === null).map((i) => ({ categoria: "servicos" as const, texto: `${i.tipo === "servico" ? "Serviço oferecido" : "Produto oferecido"}: ${i.nome}.` })),
  ];
  let baseSalva = true;
  if (novosFatos.length) {
    const { data: existentes } = await supabase.from("knowledge_base").select("conteudo").limit(5000);
    const jaTem = new Set((existentes ?? []).map((e) => chaveTexto(e.conteudo)));
    const novos = novosFatos.filter((f) => !jaTem.has(chaveTexto(f.texto)));
    if (novos.length) {
      const { error } = await supabase
        .from("knowledge_base")
        .insert(novos.map((f) => ({ tenant_id: tenantId, tipo: opcoes.arquivoId ? "arquivo" : "texto", conteudo: f.texto, categoria: f.categoria })));
      if (error) {
        console.error("[organizar] base", error.message);
        baseSalva = false;
        problemas.push("Não consegui salvar os itens da base de conhecimento.");
      } else {
        feitos.push(plural(novos.length, "informação na base de conhecimento", "informações na base de conhecimento"));
        if (opcoes.arquivoId) await supabase.from("knowledge_files").update({ entradas_geradas: novos.length }).eq("id", opcoes.arquivoId);
      }
    }
  }

  // Versões antigas trocadas na auditoria saem só depois que as novas entraram.
  if (opcoes.retirarIds?.length && baseSalva) {
    const { error } = await supabase.from("knowledge_base").delete().eq("tenant_id", tenantId).in("id", opcoes.retirarIds.slice(0, 500));
    if (error) problemas.push("Não consegui remover as versões antigas repetidas.");
    else feitos.push(plural(opcoes.retirarIds.length, "versão antiga removida", "versões antigas removidas"));
  }

  // O texto corrido original só sai quando TUDO foi salvo.
  if (opcoes.substituirId && baseSalva && problemas.length === 0) {
    const erro = await arquivarTextoCorrido(supabase, tenantId, opcoes.substituirId);
    if (erro) problemas.push(erro);
    else feitos.push("Texto corrido saiu da base (cópia em Arquivos enviados)");
  }

  for (const rota of ["/base-conhecimento", "/robo", "/catalogo", "/calendario", "/dashboard"]) revalidatePath(rota);
  return { feitos, problemas };
}

/** Para o texto que já foi organizado antes e continuou na tela. */
export async function removerTextoCorrido(id: string): Promise<{ erro: string | null }> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return { erro: "Só o dono do negócio pode alterar a base de conhecimento." };
  const erro = await arquivarTextoCorrido(supabase, tenantId, id);
  for (const rota of ["/base-conhecimento", "/robo", "/dashboard"]) revalidatePath(rota);
  return { erro };
}

/** Apaga os exemplos genéricos do cadastro ("Descreva aqui..."), que só confundem o robô. */
export async function removerExemplos() {
  const supabase = await createClient();
  if (!(await dono(supabase))) return;
  const { data } = await supabase.from("knowledge_base").select("id, conteudo, tipo").eq("tipo", "template");
  const ids = (data ?? []).filter((e) => ehExemploGenerico(e.conteudo, e.tipo)).map((e) => e.id);
  if (ids.length) await supabase.from("knowledge_base").delete().in("id", ids);
  revalidatePath("/base-conhecimento");
  revalidatePath("/robo");
}

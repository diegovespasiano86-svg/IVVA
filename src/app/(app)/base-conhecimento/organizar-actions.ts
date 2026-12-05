"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { chaveTexto, dividirEmPartes, ehExemploGenerico, normalizarPlano, PARTES_POR_LOTE } from "@/lib/organizador-plano";
import { caminhoDoNegocio, nomeSeguro } from "@/lib/leitura-base";
import { bloqueioNovoProfissional } from "@/lib/limite-profissionais";
import { importarItens } from "../catalogo/importar-actions";
import { pode } from "@/lib/permissoes";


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

export type Envio = { caminho: string; token: string } | { erro: string };

/** Endereço para o navegador mandar o arquivo DIRETO ao armazenamento (sem passar pelo limite do servidor). */
export async function iniciarEnvio(nome: string): Promise<Envio> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return { erro: "Só o dono do negócio pode configurar o robô." };
  const caminho = `${tenantId}/${crypto.randomUUID()}-${nomeSeguro(nome)}`;
  const { data, error } = await supabase.storage.from("base-conhecimento").createSignedUploadUrl(caminho);
  if (error || !data) {
    console.error("[organizar] envio", error?.message);
    return { erro: "Não consegui preparar o envio. Tente de novo." };
  }
  return { caminho, token: data.token };
}

export type Preparo = { erro: string | null; fonte: string | null; pdf: boolean; lotes: number; arquivoId: string | null };

const falhaPreparo = (erro: string): Preparo => ({ erro, fonte: null, pdf: false, lotes: 0, arquivoId: null });

/**
 * O arquivo já está guardado: extrai o texto, registra em Arquivos enviados (histórico do cliente)
 * e diz em quantos lotes a Ivva vai ler. Não altera nada na configuração do robô.
 */
export async function prepararLeitura(entrada: { caminho: string; nome: string; registrar: boolean }): Promise<Preparo> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return falhaPreparo("Só o dono do negócio pode configurar o robô.");
  if (!caminhoDoNegocio(entrada.caminho, tenantId)) return falhaPreparo("Arquivo inválido.");

  const nome = entrada.nome.toLowerCase();
  if (nome.endsWith(".doc")) return falhaPreparo("Arquivo .doc (Word antigo) não é aceito. Salve como .docx ou PDF e envie de novo.");
  const ehPdf = nome.endsWith(".pdf");
  if (!ehPdf && !/\.(docx|txt|csv|md)$/.test(nome)) return falhaPreparo("Formato não aceito. Envie PDF, Word (.docx), .txt ou .csv.");

  try {
    const baixado = await supabase.storage.from("base-conhecimento").download(entrada.caminho);
    if (baixado.error || !baixado.data) return falhaPreparo("Não encontrei o arquivo enviado. Envie de novo.");
    const buffer = Buffer.from(await baixado.data.arrayBuffer());

    let arquivoId: string | null = null;
    if (entrada.registrar) {
      const { data } = await supabase
        .from("knowledge_files")
        .insert({ tenant_id: tenantId, nome_arquivo: entrada.nome, storage_path: entrada.caminho, tamanho_bytes: buffer.length, status: "processado", erro: null })
        .select("id")
        .single();
      arquivoId = data?.id ?? null;
    }

    // PDF: a Ivva lê o próprio arquivo (inclusive digitalizado).
    if (ehPdf) return { erro: null, fonte: entrada.caminho, pdf: true, lotes: 1, arquivoId };

    let texto: string;
    let fonte = entrada.caminho;
    if (nome.endsWith(".docx")) {
      const mammoth = await import("mammoth");
      texto = (await mammoth.extractRawText({ buffer })).value;
      // O texto extraído fica guardado ao lado, para cada lote não reabrir o Word.
      fonte = `${tenantId}/leitura/${crypto.randomUUID()}.txt`;
      const copia = await supabase.storage.from("base-conhecimento").upload(fonte, Buffer.from(texto, "utf-8"), { contentType: "text/plain" });
      if (copia.error) return falhaPreparo("Não consegui preparar a leitura do arquivo. Tente de novo.");
    } else texto = buffer.toString("utf-8");

    const lotes = Math.ceil(dividirEmPartes(texto.trim()).length / PARTES_POR_LOTE);
    if (lotes === 0) return { ...falhaPreparo("O arquivo está vazio ou não tem texto."), arquivoId };
    return { erro: null, fonte, pdf: false, lotes, arquivoId };
  } catch (e) {
    console.error("[organizar] preparo", tenantId, e);
    return falhaPreparo("Não consegui abrir o arquivo agora. Tente de novo em instantes.");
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
  if (a.nome || a.tom || p.regras.length) {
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
          // O horário mora só em Endereço e horário (horarios_semana): o texto solto não é mais gravado aqui.
          regras: [...antigas, ...novas],
        },
      })
      .eq("id", tenantId);
    if (error) {
      console.error("[organizar] personalidade", error.message);
      problemas.push("Não consegui salvar a personalidade e as regras.");
    } else {
      if (a.nome || a.tom) feitos.push("Personalidade do atendimento");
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
    // O importador aceita até 500 por vez: catálogo grande vai em partes.
    let inseridos = 0;
    let jaExistiam = 0;
    for (let i = 0; i < comPreco.length; i += 500) {
      const r = await importarItens(
        comPreco.slice(i, i + 500).map((i) => ({ nome: i.nome, tipo: i.tipo === "servico" ? "servico" : "venda", categoria: i.categoria, preco: String(i.preco), duracao: i.duracao ? String(i.duracao) : "" })),
      );
      if (!r.ok) problemas.push(r.erro ?? "Não consegui cadastrar o catálogo.");
      else {
        inseridos += r.inseridos ?? 0;
        jaExistiam += r.jaExistiam ?? 0;
      }
    }
    if (inseridos) feitos.push(plural(inseridos, "item no catálogo", "itens no catálogo"));
    if (jaExistiam) feitos.push(plural(jaExistiam, "item que já estava no catálogo", "itens que já estavam no catálogo"));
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
    const { data: existentes } = await supabase.from("knowledge_base").select("conteudo").limit(20000);
    const jaTem = new Set((existentes ?? []).map((e) => chaveTexto(e.conteudo)));
    const novos = novosFatos.filter((f) => !jaTem.has(chaveTexto(f.texto)));
    if (novos.length) {
      let error: { message: string } | null = null;
      for (let i = 0; i < novos.length && !error; i += 500) {
        ({ error } = await supabase
          .from("knowledge_base")
          .insert(novos.slice(i, i + 500).map((f) => ({ tenant_id: tenantId, tipo: opcoes.arquivoId ? "arquivo" : "texto", conteudo: f.texto, categoria: f.categoria }))));
      }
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

  for (const rota of ["/base-conhecimento", "/robo", "/catalogo", "/calendario", "/dashboard", "/dashboard/boas-vindas"]) revalidatePath(rota);
  return { feitos, problemas };
}

/** Para o texto que já foi organizado antes e continuou na tela. */
export async function removerTextoCorrido(id: string): Promise<{ erro: string | null }> {
  const supabase = await createClient();
  const tenantId = await dono(supabase);
  if (!tenantId) return { erro: "Só o dono do negócio pode alterar a base de conhecimento." };
  const erro = await arquivarTextoCorrido(supabase, tenantId, id);
  for (const rota of ["/base-conhecimento", "/robo", "/dashboard", "/dashboard/boas-vindas"]) revalidatePath(rota);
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
  revalidatePath("/dashboard/boas-vindas");
  revalidatePath("/robo");
}

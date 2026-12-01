import { brl, situacaoLoja, textoPrazo, ORIGENS, type QuemFecha, type VendasConfig } from "@/lib/vendas";

export type Fala = { quem: "Cliente" | "Robô" | "Equipe" | "Sistema"; texto: string };
export type Cenario = { id: string; nome: string };

/** Quais situações o dono pode ver na simulação, conforme o que ele ligou. */
export function cenariosDisponiveis(c: VendasConfig): Cenario[] {
  const l: Cenario[] = [];
  if (c.pedidos) l.push({ id: "pedido", nome: "Pedido normal" });
  if (c.pedidos && c.horario_ativo) l.push({ id: "fora", nome: "Fora do horário" });
  if (c.pedidos) l.push({ id: "opcao", nome: "Item com opção" });
  if (c.pedidos && (c.pedido_minimo > 0 || c.pedido_minimo_entrega > 0)) l.push({ id: "minimo", nome: "Abaixo do mínimo" });
  if (c.pedidos && c.entrega && c.taxa_modo === "bairro") l.push({ id: "bairro", nome: "Taxa por bairro" });
  if (c.pedidos && c.capacidade_max > 0) l.push({ id: "lotado", nome: "Muitos pedidos" });
  if (c.orcamento) l.push({ id: "orcamento", nome: "Orçamento" });
  if (c.servicos) l.push({ id: "servico", nome: "Agendar serviço" });
  if (c.servicos && (c.servico.cancel_horas > 0 || !c.servico.robo_remarca)) l.push({ id: "cancelar", nome: "Cancelar horário" });
  if (ORIGENS.some(([k]) => c.origens[k])) l.push({ id: "origem", nome: "Cliente do anúncio/Instagram" });
  return l;
}

function pagamentoTexto(c: VendasConfig) {
  const p = [c.pagar_online && "link (Pix ou cartão)", c.pagar_pix_loja && "Pix da loja", c.pagar_entrega && "na entrega"].filter(Boolean);
  return p.length ? p.join(", ") : "a combinar com a equipe";
}

export function simular(c: VendasConfig, quem: QuemFecha, cenario: string): Fala[] {
  const f: Fala[] = [];
  const cli = (texto: string) => f.push({ quem: "Cliente", texto });
  const bot = (texto: string) => f.push({ quem: "Robô", texto });
  const sis = (texto: string, q: Fala["quem"] = "Sistema") => f.push({ quem: q, texto });
  const taxa = c.entrega ? (c.taxa_modo === "bairro" ? (c.areas[0]?.taxa ?? 0) : c.entrega_taxa) : 0;

  const fechamento = (total: number, extra = "") => {
    if (quem === "nao") {
      bot("Perfeito! Vou chamar a nossa equipe para fechar com você.");
      sis("Você recebe um alerta e continua a conversa.", "Equipe");
      return;
    }
    const desc = c.desconto_pix_pct > 0 && (c.pagar_online || c.pagar_pix_loja) ? ` (com ${c.desconto_pix_pct}% de desconto no Pix: ${brl(total * (1 - c.desconto_pix_pct / 100))})` : "";
    bot(`Resumo: ${brl(total)}${desc}${taxa ? ` + entrega ${brl(taxa)}` : ""}${extra}. Pode confirmar?`);
    cli("Pode!");
    if (c.pagar_online && c.aprovar_quando === "depois") {
      bot("Pedido anotado! Aqui está o link para pagar (Pix ou cartão).");
      sis("Pagou → o pedido aparece em “Para aprovar” com alerta e som.");
      sis(quem === "auto" ? "Entra direto em preparo e o cliente é avisado." : `Toca em Aprovar (${textoPrazo(c.tempo_preparo_min)}) → o cliente recebe a confirmação.`, quem === "auto" ? "Sistema" : "Equipe");
    } else if (c.pagar_online) {
      bot("Pedido enviado para a loja confirmar. Já te aviso e mando o link!");
      sis("Aprova → o link de pagamento vai sozinho para o cliente.", "Equipe");
    } else {
      bot(`Pedido anotado! ${quem === "auto" ? "Já vamos preparar." : "Estou confirmando com a equipe e já te aviso."}`);
      sis(quem === "auto" ? "O pedido entra direto em preparo." : "Aprova e o cliente é avisado.", quem === "auto" ? "Sistema" : "Equipe");
    }
    if (c.escalonar && quem !== "auto") sis(`Se ninguém aprovar em ${textoPrazo(c.escalonar_min)}, o dono é avisado${c.escalonar_avisa_cliente ? " e o cliente recebe um “estamos confirmando”" : ""}.`);
  };

  switch (cenario) {
    case "pedido":
      cli("Oi! Quero 2 shakes de morango" + (c.entrega ? ", para entregar." : ", para retirar."));
      bot(`Claro! 2 shakes de morango por ${brl(32)} cada = ${brl(64)}.${c.entrega ? " Qual o endereço?" : ""} Como prefere pagar? (${pagamentoTexto(c)})`);
      fechamento(64);
      break;
    case "fora": {
      const s = situacaoLoja(c, new Date(2026, 0, 4, 3, 0));
      cli("Quero um combo, por favor.");
      if (c.fora_horario === "informar") bot(`Agora estamos fechados para pedidos${s.proxima ? ` (abrimos ${s.proxima})` : ""}. Posso te ajudar com alguma dúvida enquanto isso? 🌙`);
      else {
        bot(`Agora estamos fechados, mas posso deixar seu pedido anotado para quando abrirmos${s.proxima ? ` (${s.proxima})` : ""}. Combinado?`);
        cli("Combinado.");
        sis("O pedido entra na fila marcado como “fora do horário: preparar na abertura”.");
      }
      break;
    }
    case "opcao":
      cli("Quero o shake.");
      bot("Qual tamanho? 300 ml (R$ 32) ou 500 ml (+ R$ 8)? E algum adicional?");
      cli("500 ml, com granola.");
      bot("Anotado: shake 500 ml com granola = R$ 40,00 (+ adicional). Confirma?");
      sis("As opções escolhidas aparecem no cartão do pedido para a equipe preparar certo.");
      break;
    case "minimo":
      cli("Quero só 1 café.");
      bot(`Para entregar, o pedido mínimo é ${brl(c.pedido_minimo_entrega || c.pedido_minimo)}. Quer incluir mais algum item, ou prefere retirar na loja?`);
      break;
    case "bairro": {
      const a = c.areas[0];
      cli("Entrega no " + (a?.nome || "Centro") + "?");
      bot(a ? `Entregamos sim! A taxa para ${a.nome} é ${brl(a.taxa)}${a.prazo_min ? ` e chega em cerca de ${textoPrazo(a.prazo_min)}` : ""}.` : "Cadastre os bairros abaixo para ver o exemplo.");
      cli("E o bairro Distante?");
      bot("Ainda não entregamos lá, mas você pode retirar na loja. 😊");
      break;
    }
    case "lotado":
      cli("Quero 3 lanches.");
      bot(`Anotado! Hoje estamos com muitos pedidos, então o prazo está maior (+${textoPrazo(c.capacidade_extra_min)}). Tudo bem?`);
      break;
    case "orcamento":
      cli("Meu carro está fazendo um barulho na frente.");
      bot("Entendi! Anotei o problema. Nossa equipe vai analisar e te passa o valor por aqui.");
      sis("Digita o valor → o orçamento vai para o cliente.", "Equipe");
      cli("Aprovado!");
      sis("Marca “Cliente aprovou” e o serviço começa.", "Equipe");
      break;
    case "servico": {
      cli("Quero marcar uma avaliação.");
      bot("Tenho quinta às 15h e sexta às 10h. Qual prefere?");
      cli("Quinta às 15h.");
      if (c.servico.aprovar_horario === "robo") bot("Marcado! Quinta, 15h. " + (c.servico.orientacoes.trim() ? c.servico.orientacoes.trim() : "Te esperamos! 😊"));
      else if (c.servico.aprovar_horario === "equipe") {
        bot("Pedido de horário enviado! Nossa equipe confirma em instantes.");
        sis("Aprova o horário na fila e o cliente é avisado.", "Equipe");
      } else {
        bot("Anotei suas preferências! A equipe vai marcar e te confirma por aqui.");
        sis("A equipe recebe um alerta para marcar o horário.", "Equipe");
      }
      if (c.servico.convenios.trim()) {
        cli("Vocês atendem convênio?");
        bot(`Atendemos: ${c.servico.convenios.trim()}.`);
      }
      break;
    }
    case "cancelar":
      cli("Preciso cancelar meu horário de amanhã.");
      if (!c.servico.robo_remarca) bot("Claro! Vou pedir para a nossa equipe cuidar disso e ela te responde em breve.");
      else if (c.servico.cancel_horas > 0) bot(`O cancelamento vale até ${textoPrazo(c.servico.cancel_horas * 60)} antes${c.servico.cancel_perde_sinal ? ", depois disso o sinal não é devolvido" : ""}. Vou verificar o seu caso com a equipe.`);
      else bot("Pronto, cancelei. Quando quiser remarcar é só falar!");
      break;
    case "origem": {
      const o = ORIGENS.find(([k]) => c.origens[k]);
      const cfg = o ? c.origens[o[0]] : undefined;
      cli(`Oi! Vi vocês no ${o ? o[1] : "Instagram"}.`);
      bot(cfg?.saudacao || "Oi! Que bom que você veio!");
      if (cfg?.oferta) bot(cfg.oferta);
      if (c.perguntas[0]) bot(c.perguntas[0]);
      break;
    }
  }
  return f;
}

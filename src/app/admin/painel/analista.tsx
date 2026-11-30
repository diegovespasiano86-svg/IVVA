"use client";

// Comentário do analista: o que mudou, por que importa e o que fazer. Regras fixas sobre os números da tela, sem IA.
import type { Atendimento } from "./analises";
import { analisar, type DadosCache } from "./cache-analise";
import { SINAIS, diasDesde, pagando, parteDoRobo, preco, saude, semanas, somaCusto, teto, type Empresa, type Painel } from "./dados";
import { Box, cor } from "./graficos";
import { fechamento } from "./projecao";

type Comentario = { c: "--cr" | "--am" | "--tl" | "--cyan"; o: string; porque: string; fazer: string };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const nomes = (l: Empresa[]) => l.map((e) => e.nome).join(", ");
const variacao = (atual: number, antes: number) => Math.round(((atual - antes) / antes) * 100);

/** Mudança do robô entre as duas últimas semanas completas. Só comenta com base suficiente e variação de 30% ou mais. */
function semana(e: Empresa, agora: string): Comentario | null {
  const { atual, antes } = semanas(e, agora);
  if (antes.r < 10) return null;
  const r = variacao(atual.r, antes.r);
  if (Math.abs(r) < 30) return null;
  const m = antes.c ? variacao(atual.c, antes.c) : null;
  const o = `${e.nome}: o robô enviou ${Math.abs(r)}% ${r < 0 ? "menos" : "mais"} mensagens (${atual.r} contra ${antes.r} na semana anterior).`;
  if (r > 0) return { c: "--tl", o, porque: "O robô está ganhando espaço no atendimento.", fazer: "Mostrar esse ganho ao cliente: é argumento para a assinatura." };
  const poucoMovimento = m !== null && m - r < 15;
  return {
    c: "--cr", o,
    porque: poucoMovimento
      ? `O movimento de clientes caiu em proporção parecida (${m}%), o que pode explicar a queda.`
      : `As mensagens de clientes ${m === null ? "não têm base de comparação" : `variaram só ${m}%`}, então a queda não se explica pelo movimento.`,
    fazer: "Conferir, antes de falar com o cliente, se a equipe está assumindo as conversas e em quanto tempo o robô volta (Robô > Regras).",
  };
}

function semWhats(clientes: Empresa[]): Comentario | null {
  const l = clientes.filter((e) => !e.whatsapp);
  if (!l.length) return null;
  return { c: "--am", o: `${l.length} de ${clientes.length} clientes sem WhatsApp conectado: ${nomes(l)}.`, porque: "Sem o número o robô não atende e o cliente não vê valor antes de o teste acabar.", fazer: "Marcar uma conexão assistida, de preferência na mesma semana." };
}

function daAba(aba: string, p: Painel, clientes: Empresa[], emp: Empresa, cache: DadosCache[], atendimento: Atendimento[]): Comentario[] {
  const agora = p.gerado_em;
  const l: (Comentario | null)[] = [];
  const horas = (lista: Empresa[]) => atendimento.filter((a) => lista.some((e) => e.id === a.id)).flatMap((a) => a.horas);

  if (aba === "dir") {
    l.push(...clientes.map((e) => semana(e, agora)), semWhats(clientes));
    if (!clientes.some(pagando) && clientes.length) l.push({ c: "--am", o: "Nenhum cliente com assinatura ativa.", porque: `São ${brl(clientes.reduce((t, e) => t + preco(e), 0))} por mês em jogo no fim dos testes.`, fazer: "Combinar com cada um, desde já, o que precisa funcionar para ele assinar." });
  }
  if (aba === "uso") {
    const h = horas(clientes), total = h.reduce((t, x) => t + x.n, 0);
    const fora = h.filter((x) => x.s === 0 || x.s === 6 || x.h < 8 || x.h >= 18).reduce((t, x) => t + x.n, 0);
    if (total >= 30) l.push({ c: "--cyan", o: `${Math.round((fora / total) * 100)}% das mensagens chegam fora do horário comercial.`, porque: "É quando a equipe costuma não estar disponível e o robô responde sozinho.", fazer: "Usar esse número na conversa de venda e de renovação." });
    const menos = SINAIS.map(([t, f]) => ({ t, falta: clientes.filter((e) => !f(e, agora)) })).sort((a, b) => b.falta.length - a.falta.length)[0];
    if (menos?.falta.length) l.push({ c: "--am", o: `Sinal menos cumprido: ${menos.t} (falta em ${nomes(menos.falta)}).`, porque: "Recurso parado é valor que o cliente paga e não recebe. Confira se ele se aplica a cada negócio.", fazer: "Ensinar esse recurso na próxima conversa com quem precisa dele." });
    const sem = atendimento.filter((a) => clientes.some((e) => e.id === a.id) && a.sem_resposta > 5);
    if (sem.length) l.push({ c: "--cr", o: sem.map((a) => `${clientes.find((e) => e.id === a.id)!.nome}: ${a.sem_resposta} esperas sem resposta em 24h`).join("; ") + ".", porque: "Pode ser venda perdida, mas a conta inclui mensagens de encerramento, como um agradecimento.", fazer: "Abrir algumas conversas junto com o cliente antes de tirar conclusão." });
  }
  if (aba === "emp") {
    l.push(semana(emp, agora));
    if (!emp.whatsapp) l.push(semWhats([emp]));
    const parte = parteDoRobo(emp.dias);
    if (parte !== null && parte < 40) l.push({ c: "--am", o: `A equipe dá ${100 - parte}% das respostas (30 dias).`, porque: "O robô está sendo pouco aproveitado e o cliente pode achar que ele não ajuda.", fazer: "Entender por que a equipe assume e ajustar as regras de quando chamar uma pessoa e de quando o robô volta." });
    const falta = SINAIS.filter(([, f]) => !f(emp, agora)).map(([t]) => t);
    l.push(falta.length
      ? { c: "--cyan", o: `Saúde em ${saude(emp, agora)}%. Falta: ${falta.join(", ")}.`, porque: "Quanto mais recursos em uso, mais difícil o cliente sair.", fazer: "Escolher um só item para resolver nesta semana." }
      : { c: "--tl", o: "Todos os sinais de uso cumpridos.", porque: "É um cliente pronto para virar caso de sucesso.", fazer: "Pedir depoimento e indicação." });
    const sumido = diasDesde(emp.ultimo_acesso, agora);
    if (sumido !== null && sumido >= 5) l.push({ c: "--cr", o: `Ninguém acessa há ${sumido} dias.`, porque: "Abandono costuma começar assim.", fazer: "Ligar para o responsável." });
  }
  if (aba === "fin") {
    const f = fechamento(p);
    const acima = clientes.filter((e) => f.previsto(somaCusto(e.consumo)) > teto(e));
    l.push(acima.length
      ? { c: "--cr", o: `Previsão acima do teto: ${nomes(acima)}.`, porque: "Esses clientes consomem mais do que o planejado para o plano.", fazer: "Ver na aba Custo e cache o que reduz o custo, ou rever o plano." }
      : { c: "--tl", o: "Nenhum cliente com previsão acima do teto neste mês.", porque: `Com ${f.medidos} ${f.medidos === 1 ? "dia medido" : "dias medidos"}, ainda é cedo para confiar.`, fazer: "Reavaliar com pelo menos 7 dias medidos." });
    if (!clientes.some(pagando)) l.push({ c: "--am", o: `Custo de IA do mês: ${brl(somaCusto([...p.empresas.flatMap((e) => e.consumo), ...p.consumo_sem_cliente]))}, sem receita de assinatura.`, porque: "Por enquanto todo custo é investimento em teste.", fazer: "Acompanhar semanalmente e ligar cada teste a uma data de decisão." });
  }
  if (aba === "cache") {
    const a = p.empresas.map((e) => analisar(e, cache.find((d) => d.id === e.id), 0.17));
    const pouca = a.filter((x) => x.confianca === "Baixa" || x.confianca === "Sem dados").length;
    const ligados = a.filter((x) => x.modo === "ligado").length;
    l.push({ c: "--am", o: `${pouca} de ${a.length} contas ainda com pouca ou nenhuma amostra.`, porque: "Decidir agora seria decidir com pouco dado; as economias da tela são estimativas.", fazer: "Esperar ao menos 7 dias de medição antes de testar ou ligar." });
    l.push({ c: "--cyan", o: ligados ? `Cache ligado em ${ligados} conta(s).` : "Cache desligado no atendimento real.", porque: ligados ? "A economia medida mostra se vale manter." : "O robô funciona como sempre funcionou.", fazer: ligados ? "Conferir a coluna Economia medida." : "Nenhuma ação necessária até a próxima revisão." });
  }
  if (aba === "cres") {
    const lista = p.leads.filter((x) => !x.admin && !["teste", "interna"].includes(p.empresas.find((e) => e.id === x.tenant_id)?.tipo ?? ""));
    const contas = lista.map((x) => p.empresas.find((e) => e.id === x.tenant_id)).filter((e): e is Empresa => !!e);
    const zap = contas.filter((e) => e.whatsapp).length;
    if (contas.length && zap < contas.length) l.push({ c: "--cr", o: `Das listas, ${contas.length} criaram conta e ${zap} ${zap === 1 ? "conectou" : "conectaram"} o WhatsApp.`, porque: "Esse é o passo em que o interessado trava antes de ver o robô trabalhando.", fazer: "Oferecer a conexão junto, por chamada, logo depois do cadastro." });
    if (p.cadastros_parados.length) l.push({ c: "--am", o: `${p.cadastros_parados.length} cadastro(s) parado(s) no meio.`, porque: "Já demonstraram interesse: costumam ser mais fáceis de recuperar do que um contato novo.", fazer: "Falar com os mais recentes primeiro." });
    const acabando = clientes.filter((e) => !pagando(e) && e.teste_fim && -(diasDesde(e.teste_fim, agora) ?? 0) <= 15);
    if (acabando.length) l.push({ c: "--cr", o: `Teste terminando em até 15 dias: ${nomes(acabando)}.`, porque: "É a janela de decisão da assinatura.", fazer: "Mostrar os resultados do período e propor o plano." });
  }

  // Mais urgente primeiro; no máximo três, para o comentário continuar legível.
  const peso = { "--cr": 0, "--am": 1, "--cyan": 2, "--tl": 3 };
  return l.filter((x): x is Comentario => !!x).sort((a, b) => peso[a.c] - peso[b.c]).slice(0, 3);
}

export default function Analista(props: { aba: string; p: Painel; clientes: Empresa[]; emp: Empresa; cache: DadosCache[]; atendimento: Atendimento[] }) {
  const l = daAba(props.aba, props.p, props.clientes, props.emp, props.cache, props.atendimento);
  return (
    <div className="g">
      <Box w="w12" t="Comentário do analista">
        {!l.length && <p className="vazio">Nada fora do esperado nesta tela.</p>}
        <ul className="leitura">
          {l.map((x) => (
            <li key={x.o} style={cor(x.c)}>
              <b>{x.o}</b>
              <small>Por que importa: {x.porque}</small>
              <small>O que fazer: {x.fazer}</small>
            </li>
          ))}
        </ul>
      </Box>
    </div>
  );
}

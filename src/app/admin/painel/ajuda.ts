// Explicações que aparecem ao passar o mouse (ou tocar) em cada indicador, gráfico e botão do painel.
import { TETO } from "./dados";

const T = `${TETO * 100}%`;

export const AJUDA: Record<string, string> = {
  // Abas
  "Diretoria": "O resumo do negócio em uma tela: receita, custo, quem precisa de contato hoje e como a operação está andando.",
  "Uso e saúde": "Quem está aproveitando o sistema e quem não está, recurso por recurso. Também mostra a que horas os clientes chamam.",
  "Raio-X da empresa": "Tudo sobre uma empresa só: uso, atendimento, custo, o que falta configurar e como ajudar.",
  "Financeiro": "Quanto entra, quanto a inteligência artificial custa e quem dá lucro ou prejuízo.",
  "Custo e cache": "Economia de custo da IA, cliente por cliente, com a chave para ligar ou desligar o cache.",
  "Crescimento": "De interessado a pagante: funil, testes acabando, cadastros parados e chances de vender plano maior.",

  // Todas as abas
  "Comentário do analista": "O que mudou, por que importa e o que fazer, em até três pontos. É montado por regras a partir dos números da tela, sem IA: use como roteiro e confirme antes de falar com o cliente.",

  // Diretoria
  "Receita no mês": "Soma das mensalidades, a preço de tabela, dos clientes com assinatura ativa. Quem está em teste não entra.",
  "Em teste, se assinarem": "Quanto entraria por mês se todos os clientes que ainda não pagam assinassem o plano atual. É potencial, não é dinheiro garantido.",
  "Custo de IA no mês": "Quanto a inteligência artificial consumiu neste mês, calculado pelo volume medido. A cobrança real é a fatura da Anthropic.",
  "Clientes": "Contas marcadas como Cliente. Contas internas, de teste ou a conferir ficam fora dos números gerais.",
  "Usando de verdade": "Clientes com WhatsApp conectado em que o robô respondeu nos últimos 7 dias. É o sinal mais forte de que o sistema virou rotina.",
  "Resposta pelo robô": "De cada 100 respostas dadas aos clientes finais em 30 dias, quantas foram do robô. O resto foi a equipe.",
  "Leitura de hoje": "Os principais fatos de hoje escritos em frases, montados por regras a partir dos números desta tela.",
  "Falar hoje, nesta ordem": "Lista de quem merece contato, do mais urgente ao menos urgente. A ordem vem de regras: risco de perder, ajuda necessária e chance de venda.",
  "Movimento da operação · 14 dias": "Mensagens por dia nos últimos 14 dias completos (até ontem). Azul: o que os clientes finais mandaram. Rosa: respostas do robô. Roxo: respostas da equipe.",
  "Esta semana contra a anterior": "Compara os últimos 7 dias completos (até ontem) com os 7 dias antes deles. Seta para cima é crescimento; queda forte do robô merece uma ligação.",
  "Saúde dos clientes": "Nota de 0 a 100% de quanto cada cliente aproveita o sistema. São 8 sinais de uso valendo o mesmo. Passe o mouse em cada círculo para ver o que falta. Verde: 60% ou mais. Amarelo: 35% a 59%. Vermelho: abaixo de 35%.",
  "Recursos que os clientes adotaram": "Para cada um dos 8 sinais de saúde, quantos clientes já usam. A barra mais curta mostra onde vale ensinar.",
  "Quem atende · 30 dias": "Divisão das respostas dos últimos 30 dias entre o robô e a equipe do cliente.",
  "Risco": "Chance de perder o cliente ou de ele ter um problema. Prioridade máxima.",
  "Ajudar": "O cliente ainda não está usando algo importante. Um contato resolve.",
  "Upsell": "Hora de oferecer um plano maior ou um pacote.",
  "Lead": "Pessoa que deixou os dados e ainda não criou a conta.",

  // Os 8 sinais
  "WhatsApp": "O número está conectado. Sem isso o robô não atende ninguém.",
  "Horários": "Os horários de funcionamento por dia estão cadastrados.",
  "Base": "A base de conhecimento tem pelo menos 10 itens: é o que o robô sabe sobre o negócio.",
  "Testou": "Já fez ao menos um teste no simulador.",
  "Robô atende": "O robô respondeu clientes reais nos últimos 30 dias.",
  "Agenda": "Já existe ao menos um agendamento no sistema.",
  "Recebe online": "Tem conta de recebimento ligada (Asaas ou Mercado Pago) ou já criou cobrança.",
  "Acessou na semana": "Alguém da empresa entrou no sistema nos últimos 7 dias.",

  // Uso
  "Mapa de uso · clique no nome para detalhar": "Cada linha é uma empresa e cada quadrado é um sinal de uso. Verde aceso: usa. Apagado: não usa.",
  "Saúde": "Quantos dos 8 sinais de uso a empresa cumpre, em porcentagem.",
  "Tipo": "Cliente entra nas contas gerais. Interna, teste e a conferir ficam de fora. Troque no Raio-X da empresa.",
  "Último acesso": "Última vez que alguém da empresa entrou no sistema.",
  "Respostas pelo robô · 30 dias": "Em cada empresa, a parte das respostas que o robô deu sozinho. Barra baixa: a equipe está fazendo o trabalho do robô.",
  "Recebimento online · clientes": "Quantos clientes têm cada forma de receber ligada, e quantas cobranças foram criadas e pagas.",
  "Vendas lançadas por forma · clientes": "Vendas registradas no sistema por forma de pagamento: quantidade e valor.",
  "Quando os clientes chamam · 30 dias": "Cada quadrado é um dia da semana e uma hora. Quanto mais forte a cor, mais mensagens chegaram. Mostra os horários de pico.",
  "Fora do horário comercial": "Parte das mensagens que chegaram antes das 8h, depois das 18h ou no fim de semana. É onde o robô mais faz diferença.",
  "Resposta do robô": "Tempo do meio (mediana) entre o cliente escrever e o robô responder, em 30 dias.",
  "Resposta da equipe": "Tempo do meio (mediana) entre o cliente escrever e uma pessoa responder, em 30 dias. Conta só o que foi respondido em até 24 horas.",
  "Sem resposta em 24h": "Vezes em que o cliente escreveu e ninguém respondeu em 24 horas. Atenção: um simples 'obrigado' no fim da conversa também conta, então confira antes de cobrar.",
  "Tempo de resposta por empresa · 30 dias": "Quem responde rápido e quem deixa cliente esperando. Tempos são a mediana das respostas dadas em até 24 horas.",
  "Contatos na base": "Pessoas cadastradas no CRM.",
  "Conversas": "Conversas de WhatsApp registradas desde o início.",
  "Itens de conhecimento": "Perguntas, respostas e informações que o robô usa para atender.",
  "Agendamentos": "Horários marcados no sistema, e quantos o próprio robô marcou.",
  "Pessoas com acesso": "Usuários que podem entrar no sistema.",
  "Tamanho do banco": "Espaço ocupado pelos dados do sistema inteiro. Ajuda a prever quando o plano do banco precisará aumentar.",

  // Raio-X
  "Mensagens recebidas": "Mensagens que os clientes finais mandaram em 30 dias.",
  "Respostas do robô": "Mensagens enviadas pelo robô em 30 dias, comparadas com as da equipe.",
  "Vendas lançadas": "Vendas registradas no sistema, separadas por forma de pagamento.",
  "Indicadores": "Quatro termômetros da empresa. Passe o mouse em cada círculo.",
  "Saúde de uso": "Quantos dos 8 sinais de uso esta empresa cumpre. A lista 'O que compõe a saúde' mostra quais.",
  "Limite do plano": "Conversas usadas no mês em relação ao que o plano inclui. O número no centro é a quantidade; o círculo é a porcentagem.",
  "Equipe assumiu": "Parte das conversas em que uma pessoa respondeu pelo celular e assumiu o atendimento.",
  "O que compõe a saúde": "Os 8 sinais que formam a nota de saúde, o que está cumprido e o que fazer com o que falta.",
  "Atendimento por dia · 14 dias": "Mensagens por dia desta empresa nos 14 dias até ontem: recebidas, respondidas pelo robô e pela equipe.",
  "Como ajudar este cliente": "Ações sugeridas por regras, da mais urgente à menos urgente.",
  "Configuração do robô": "Quanto o robô desta empresa foi preparado: base, regras, testes, produtos, mídias e campanhas.",
  "Conexões e recursos": "O que está ligado nesta conta.",
  "Teto do plano (25%)": `Quanto aceitamos gastar de IA com este cliente por mês: ${T} da mensalidade.`,
  "Mensalidade menos custo": "O que sobra da mensalidade depois do custo de IA. Não inclui servidor, impostos nem taxas.",
  "Custo por resposta": "Custo médio de cada chamada à IA no atendimento e no simulador. Uma resposta pode precisar de mais de uma chamada.",
  "Custo acumulado no mês contra o teto": "Azul: custo somando dia a dia. Verde: média dos clientes. Vermelho tracejado: o ritmo máximo permitido. Se o azul passar do vermelho, o mês vai estourar.",
  "De onde vem o custo": "Em que tarefa a IA está sendo gasta: atendimento, testes, leitura de arquivos e outras.",

  // Financeiro
  "Resultado": "Receita das assinaturas menos o custo de IA. Não é o lucro final: faltam servidor, anúncios, impostos e taxas.",
  "Clientes acima do teto": `Clientes cujo custo de IA no mês já passou de ${T} da mensalidade.`,
  "Teto somado": "Soma dos limites de custo de todos os clientes no mês.",
  "Custo acumulado, média e teto": "Azul: custo somando dia a dia. Verde: média por cliente. Vermelho tracejado: ritmo máximo permitido.",
  "Fechamento previsto do mês": "O gasto até hoje mais o ritmo medido nos dias que faltam: quanto cada empresa deve custar até o fim do mês e quanto sobra da mensalidade. É estimativa.",
  "Ganho e perda por empresa": "Para cada empresa: o que paga, o que custa, o limite e o resultado de hoje.",
  "Plano": "Plano contratado.",
  "Mensalidade": "Preço de tabela do plano.",
  "Pagando": "Se a assinatura está ativa hoje.",
  "Custo no mês": "Custo de IA medido desde o começo do mês. Vermelho: passou do teto.",
  "Teto": `Limite de custo de IA por mês: ${T} da mensalidade.`,
  "Resultado hoje": "O que já foi pago menos o custo de IA. Quem não paga aparece negativo.",

  // Custo e cache
  "Projeção por mês": "Custo mensal estimado de IA dos clientes, repetindo o ritmo dos dias de uso, sem cache.",
  "Com cache": "A mesma projeção se o cache fosse ligado em todos os clientes.",
  "Economia possível": "Diferença entre as duas projeções: o que o cache pode poupar por mês.",
  "Economia já medida": "O que o cache de fato poupou nas chamadas dos últimos 30 dias. É medição, não previsão.",
  "Cache ligado": "Clientes com o cache valendo no WhatsApp real.",
  "Acima do teto": "Clientes que, mesmo com cache, passariam do limite de custo do plano.",
  "Escolha por cliente": "O cache faz a IA guardar por 5 minutos a parte das instruções que não muda e cobrar 10% por ela quando reaproveita. A gravação custa 25% a mais, por isso só compensa com mensagens próximas umas das outras.",
  "Desligado": "O robô funciona exatamente como sempre.",
  "Só simulador": "O cache vale apenas nos testes do simulador. O WhatsApp real não muda.",
  "Ligado": "O cache vale também no atendimento real. Pede confirmação.",
  "Acompanhamento por cliente": "Os números que sustentam cada recomendação.",
  "Respostas 30 dias": "Respostas do robô nos últimos 30 dias.",
  "Por dia de uso": "Média de respostas por dia desde a primeira resposta do período.",
  "Até 5 min": `Parte das chamadas que acontecem até 5 minutos depois da anterior: só essas reaproveitam o cache.`,
  "Confiança": "Quanto dá para confiar na análise. Alta: 100 chamadas medidas ou mais. Média: 20 ou mais (ou 100 respostas). Baixa: pouca amostra.",
  "Custo medido": "Custo registrado nos últimos 30 dias no atendimento e no simulador.",
  "Por resposta": "Custo estimado de cada resposta do robô sem cache. Com asterisco: estimado pela média das outras empresas.",
  "Mês sem cache": "Projeção de um mês no ritmo atual, sem cache.",
  "Mês com cache": "A mesma projeção com o cache ligado.",
  "Economia prevista": "Quanto o cache deve poupar, calculado pelo ritmo de mensagens deste cliente.",
  "Economia medida": "Quanto poupou de verdade nas chamadas com cache (entre parênteses, quantas foram).",
  "Custo por dia · com e sem cache (14 dias)": "Os 14 dias até ontem. Linha cheia: custo real. Linha tracejada: quanto teria custado sem cache. O espaço entre elas é a economia.",
  "Ritmo: chamadas em até 5 minutos": "Quanto mais alto, mais o cache é reaproveitado. Abaixo de 22% ele sai mais caro do que não usar.",
  "Projeção do mês sem cache": "Quem vai custar mais se nada mudar.",
  "Quanto o cache pode economizar por mês": "Onde ligar o cache traz mais dinheiro de volta.",

  // Crescimento
  "Funil das listas de interesse": "O caminho de quem deixou os dados: criou a conta, conectou o WhatsApp e passou a pagar. A porcentagem é em relação ao passo anterior e mostra onde as pessoas param.",
  "Fim dos testes": "Clientes em teste, do que termina primeiro ao último. Fale com eles antes de acabar.",
  "Pessoas das listas": "Cada pessoa que deixou os dados e em que ponto está.",
  "Começaram o cadastro e pararam": "Preencheram parte do cadastro e não concluíram. São os contatos mais quentes para recuperar.",
  "Oportunidades de plano maior": "Clientes que já usaram 80% das conversas do mês ou têm 2 ou mais profissionais no plano Essencial.",
};

/** Atributos que ligam a explicação a um elemento. Sem texto, não marca nada. */
export const aj = (chave: string, texto: string | undefined = AJUDA[chave]) => (texto ? { "data-ajuda": texto, tabIndex: 0 } : {});

/** Roteiro curto de cada aba: a pergunta que ela responde e por onde começar. */
export const GUIAS: Record<string, string[]> = {
  dir: ["Pergunta: como está o negócio hoje e o que eu faço agora?", "Comece pela Leitura de hoje, depois ligue para quem está no topo de Falar hoje.", "Meta saudável: todos os clientes em Usando de verdade e saúde verde."],
  uso: ["Pergunta: quem está aproveitando o sistema?", "No mapa, os quadrados apagados são o roteiro da próxima conversa com o cliente.", "Use os horários de pico para mostrar ao cliente o valor do robô fora do expediente."],
  emp: ["Pergunta: o que está acontecendo nesta empresa?", "Veja a saúde e o que falta, depois o atendimento e por fim o custo.", "É a tela para abrir antes de uma reunião com o cliente."],
  fin: ["Pergunta: estou ganhando ou perdendo dinheiro?", "Olhe o Fechamento previsto: ele avisa antes de o mês estourar.", "Aqui só entra o custo de IA; os demais custos ainda não são registrados."],
  cache: ["Pergunta: onde dá para gastar menos sem piorar o robô?", "Teste primeiro em Só simulador, confira as respostas e só então ligue.", "Siga a recomendação de cada cliente; com Confiança baixa, espere mais dados."],
  cres: ["Pergunta: de onde vem o próximo pagante?", "Primeiro os cadastros parados e os testes acabando, depois as chances de plano maior.", "No funil, o passo com a menor porcentagem é o gargalo."],
};

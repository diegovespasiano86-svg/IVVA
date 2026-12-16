// E-mail do relatório de uso da IA de dezembro/2026 (Toque de Minas). Envio único, feito pelo admin.
export const DESTINO = "admtoquedeminas@gmail.com";
export const ASSUNTO = "Vinicius, o relatório de uso da IA do Toque de Minas 📊";

export const TEXTO = `Oi, Vinicius! Tudo bem? 😊

Preparamos o relatório do uso da IA no atendimento do Toque de Minas (PDF em anexo).

- Consumo nos últimos 30 dias: R$ 497,21
- Respostas do robô: 1.667 (cerca de R$ 0,30 cada)
- Valor do seu plano: R$ 597,00 (faltam R$ 99,79)

O que mais pesou foi o tamanho das informações que o robô lê a cada resposta (regras, catálogo, base e histórico).

Já ajustamos: regras mais enxutas, reaproveitamento das informações entre respostas e um modelo de IA mais econômico.

Vamos acompanhar o consumo e te avisar antes de chegar a R$ 597,00. Se tiver algum problema, é só chamar o nosso suporte. 💜

Equipe ivva`;

const kpi = (valor: string, rotulo: string) =>
  `<td width="33%" style="padding:12px 6px;text-align:center;background:#ffffff;border:6px solid #fbf6ee"><div style="font-size:20px;font-weight:bold;color:#6d5be0">${valor}</div><div style="font-size:12px;color:#665f72">${rotulo}</div></td>`;

export const HTML = `<div style="background:#fbf6ee;padding:20px 8px;font-family:Arial,sans-serif;color:#221d2c;font-size:15px;line-height:1.6">
<table role="presentation" width="100%" style="max-width:600px;margin:0 auto;border-collapse:collapse"><tr><td>
<img src="https://app.ivva.app.br/email/logo-header.png" alt="ivva" width="600" style="width:100%;height:auto;display:block">
<h2 style="margin:18px 0 6px">Relatório de uso da IA · Toque de Minas</h2>
<p>Oi, Vinicius! Tudo bem? 😊<br>Separamos para você um resumo do uso da IA no seu atendimento. O relatório completo, com os gráficos, está no PDF em anexo.</p>
<table role="presentation" width="100%" style="border-collapse:collapse"><tr>${kpi("R$ 497,21", "consumo em 30 dias")}${kpi("1.667", "respostas do robô")}${kpi("R$ 0,30", "por resposta")}</tr></table>
<p style="margin:14px 0 4px"><b>Seu plano: R$ 597,00</b> · faltam R$ 99,79</p>
<table role="presentation" width="100%" style="border-collapse:collapse"><tr><td width="83%" style="background:#6d5be0;height:14px;font-size:0">&nbsp;</td><td width="17%" style="background:#e4def5;height:14px;font-size:0">&nbsp;</td></tr></table>
<p><b>O que mais pesou:</b> o tamanho das informações que o robô lê a cada resposta (regras, catálogo, base e histórico).</p>
<p><b>O que já ajustamos:</b> regras mais enxutas, reaproveitamento das informações entre respostas e um modelo de IA mais econômico.</p>
<p>Vamos acompanhar o consumo e te avisar antes de chegar a R$ 597,00. Se tiver algum problema, é só chamar o nosso suporte. 💜</p>
<p style="color:#665f72">Equipe ivva</p>
</td></tr></table></div>`;

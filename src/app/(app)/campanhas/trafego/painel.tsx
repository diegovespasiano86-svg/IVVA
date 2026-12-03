"use client";

import { useState, useSyncExternalStore } from "react";
import CopiarBotao from "@/components/copiar-botao";
import Janela from "@/components/janela";

const CHAVE = "ivva:trafego";
type Estado = { feitos: number[]; telefone: string; campanha: string; verba: string; investido: string; conversas: string; vendas: string; receita: string };
const VAZIO: Estado = { feitos: [], telefone: "", campanha: "anuncio-dezembro", verba: "", investido: "", conversas: "", vendas: "", receita: "" };

const PASSOS = [
  { icone: "📘", titulo: "Preparar a Meta (Instagram e Facebook)", como: "Deixe pronta a página, o Instagram profissional e a conta de anúncios. A conexão direta com a ivva depende da aprovação da Meta e aparece aqui quando liberar.", precisa: "Página no Facebook, Instagram profissional e conta de anúncios.", botao: "Já tenho tudo" },
  { icone: "🔎", titulo: "Preparar o Google Ads", como: "Tenha a conta criada. A leitura automática dos resultados vem depois da aprovação do Google. Se você só anuncia na Meta, pule.", precisa: "Uma conta do Google Ads.", botao: "Pronto ou não vou usar" },
  { icone: "🔗", titulo: "Marcar de onde vem cada cliente", como: "Crie o link abaixo e use no anúncio. A mensagem já chega dizendo de qual campanha a pessoa veio.", precisa: "Usar o link no anúncio.", botao: "Usei o link no anúncio" },
  { icone: "🛑", titulo: "Definir o limite do mês", como: "Escolha quanto quer investir. Compare com o que gastou no painel abaixo.", precisa: "O dinheiro do anúncio é cobrado pela Meta e pelo Google, não pela ivva.", botao: "Limite definido" },
];

const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};
const ler = () => {
  try {
    return localStorage.getItem(CHAVE) ?? "";
  } catch {
    return "";
  }
};

const numero = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function PainelTrafego() {
  const bruto = useSyncExternalStore(assinar, ler, () => "");
  const [reserva, setReserva] = useState<Estado | null>(null);
  let salvo = VAZIO;
  try {
    if (bruto) salvo = { ...VAZIO, ...JSON.parse(bruto) };
  } catch {}
  const e = reserva ?? salvo;
  const muda = (p: Partial<Estado>) => {
    const novo = { ...e, ...p };
    setReserva(novo);
    try {
      localStorage.setItem(CHAVE, JSON.stringify(novo));
    } catch {}
    ouvintes.forEach((f) => f());
  };

  const tel = e.telefone.replace(/\D/g, "");
  const link = tel.length >= 10 ? `https://wa.me/${tel.startsWith("55") && tel.length >= 12 ? tel : `55${tel}`}?text=${encodeURIComponent(`Oi! Vim pelo anúncio (${e.campanha || "anúncio"}).`)}` : "";
  const investido = numero(e.investido);
  const vendas = numero(e.vendas);
  const receita = numero(e.receita);
  const verba = numero(e.verba);
  const campo = (k: "investido" | "conversas" | "vendas" | "receita" | "verba", rotulo: string) => (
    <label className="text-[12.5px] font-semibold">
      {rotulo}
      <input className="input mt-1 w-full" inputMode="decimal" value={e[k]} onChange={(ev) => muda({ [k]: ev.target.value })} />
    </label>
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <Janela botao="👁 Ver como vai ficar" titulo="Como vai ficar no seu dia" className="btn btn-primary btn-md">
          <div className="rounded-xl bg-surface-soft px-4 py-3 text-[13px]">
            <p className="font-bold">📊 Segunda, 8h · resumo da semana</p>
            <p className="mt-1">Você investiu R$ 150, chegaram 23 conversas e 5 viraram venda.</p>
            <p className="mt-2 rounded-lg bg-teal/10 px-3 py-2">💡 O anúncio com foto trouxe cliente mais barato que o de vídeo. Quer mover a verba?</p>
          </div>
          <p className="mt-2 text-[12px] text-ink-faint">Exemplo ilustrativo, não é promessa de resultado. O resumo automático chega com a conexão das plataformas.</p>
        </Janela>
        <Janela botao="🤔 Faz sentido para mim?" titulo="Faz sentido configurar?" className="btn btn-secondary btn-md">
          <p className="text-[13px] font-bold">Provavelmente sim, se você:</p>
          <ul className="list-disc pl-5 text-[13px]"><li>já anuncia ou pretende investir todo mês;</li><li>quer saber qual anúncio vira venda, não só curtida;</li><li>responde rápido quem chega (o robô ajuda).</li></ul>
          <p className="mt-3 text-[13px] font-bold">Pode esperar, se você:</p>
          <ul className="list-disc pl-5 text-[13px]"><li>ainda não anuncia;</li><li>não tem catálogo com preço e foto prontos;</li><li>vive de indicação e já está com a agenda cheia.</li></ul>
          <p className="mt-2 text-[12px] text-ink-faint">Dá para usar todo o resto da ivva sem anunciar.</p>
        </Janela>
      </div>

      <section className="card px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-extrabold">Sua configuração: {e.feitos.length} de {PASSOS.length}</h2>
          {e.feitos.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => muda({ feitos: [] })}>Recomeçar</button>}
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-soft"><span className="block h-full rounded-full bg-gradient-to-r from-[#2fbf9f] to-[#8b7fe8] transition-all" style={{ width: `${(e.feitos.length / PASSOS.length) * 100}%` }} /></div>
        <ol className="mt-3 flex flex-col gap-2.5">
          {PASSOS.map((p, i) => {
            const feito = e.feitos.includes(i);
            return (
              <li key={p.titulo} className={`flex gap-3 rounded-xl border px-3.5 py-3 ${feito ? "border-teal/50 bg-teal/5" : "border-border"}`}>
                <span aria-hidden className="text-[20px]">{feito ? "✅" : p.icone}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold">{i + 1}. {p.titulo}</p>
                  <p className="text-[12.5px] leading-snug">{p.como}</p>
                  <p className="mt-0.5 text-[12px] text-ink-faint">Precisa: {p.precisa}</p>
                  {i === 2 && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <input className="input" aria-label="Seu WhatsApp com DDD" placeholder="Seu WhatsApp com DDD" inputMode="tel" value={e.telefone} onChange={(ev) => muda({ telefone: ev.target.value })} />
                      <input className="input" aria-label="Nome da campanha" placeholder="Nome da campanha" maxLength={40} value={e.campanha} onChange={(ev) => muda({ campanha: ev.target.value })} />
                      {link && <div className="flex flex-wrap items-center gap-2 sm:col-span-2"><code className="min-w-0 break-all rounded bg-surface-soft px-2 py-1 text-[11.5px]">{link}</code><CopiarBotao texto={link} rotulo="Copiar link" /></div>}
                    </div>
                  )}
                  {i === 3 && <div className="mt-2 max-w-[220px]">{campo("verba", "Quanto investir por mês (R$)")}</div>}
                </div>
                <div>
                  {feito ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => muda({ feitos: e.feitos.filter((x) => x !== i) })}>Desfazer</button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => muda({ feitos: [...e.feitos, i] })}>{p.botao}</button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="card mt-3.5 px-5 py-4">
        <h2 className="text-[15px] font-extrabold">Quanto custou e quanto voltou</h2>
        <p className="mb-3 text-[12.5px] text-ink-soft">Digite os números do mês (o gasto você vê na Meta ou no Google). Fica salvo neste aparelho.</p>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {campo("investido", "Investido (R$)")}
          {campo("conversas", "Conversas que chegaram")}
          {campo("vendas", "Vendas fechadas")}
          {campo("receita", "Valor vendido (R$)")}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            ["Custo por conversa", investido && numero(e.conversas) ? brl(investido / numero(e.conversas)) : "—"],
            ["Custo por cliente (CAC)", investido && vendas ? brl(investido / vendas) : "—"],
            ["Retorno sobre o anúncio", investido && receita ? `${(receita / investido).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}x` : "—"],
            ["Limite do mês", verba ? `${Math.round((investido / verba) * 100)}% usado` : "—"],
          ].map(([r, v]) => (
            <div key={r} className="rounded-xl bg-surface-soft px-3 py-2.5">
              <p className="text-[11px] font-bold uppercase text-ink-faint">{r}</p>
              <p className="text-[18px] font-extrabold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        {verba > 0 && investido > verba && <p className="mt-2 text-[12.5px] font-semibold text-coral">Você passou do limite que definiu para o mês.</p>}
      </section>
    </>
  );
}

"use client";

import { useState, useTransition } from "react";
import { horariosLivres, marcarHorario, type Horario } from "./actions";

const FUSO = "America/Sao_Paulo";
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const diaSP = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: FUSO });

export default function Agendar({ codigo, servicos, profissionais }: { codigo: string; servicos: { id: string; nome: string; preco: number; duracao: number }[]; profissionais: { id: string; nome: string }[] }) {
  const [servico, setServico] = useState<string | null>(servicos.length === 1 ? servicos[0].id : null);
  const [prof, setProf] = useState<string | null>(null);
  const [dia, setDia] = useState(() => diaSP(new Date()));
  const [horarios, setHorarios] = useState<Horario[] | null>(null);
  const [escolhido, setEscolhido] = useState<Horario | null>(null);
  const [nome, setNome] = useState("");
  const [tel, setTel] = useState("");
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState(false);
  const [indo, iniciar] = useTransition();
  const [agora] = useState(() => Date.now());
  const dias = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(agora + i * 86400000);
    return { id: diaSP(d), rot: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : d.toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit" }) };
  });
  const s = servicos.find((x) => x.id === servico);

  const buscar = (sv: string | null, p: string | null, d: string) => {
    setEscolhido(null);
    setErro("");
    if (!sv) return;
    iniciar(async () => {
      const r = await horariosLivres(codigo, sv, p, d);
      setHorarios(r.horarios);
      if (r.erro) setErro(r.erro);
    });
  };

  if (feito && escolhido && s) {
    const q = new Date(escolhido.data_hora);
    return (
      <section className="mt-6 rounded-2xl border border-[#0b7a64]/30 bg-[#e3f4ef] px-5 py-6 text-center">
        <p className="text-[34px]" aria-hidden>✅</p>
        <h2 className="text-[18px] font-extrabold">Horário marcado!</h2>
        <p className="mt-1 text-[14px]">{s.nome} · {q.toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "long", day: "2-digit", month: "long" })} às {q.toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}{escolhido.professional_nome ? ` com ${escolhido.professional_nome}` : ""}.</p>
        <p className="mt-2 text-[12.5px] text-[#41564d]">O negócio pode chamar você no WhatsApp para confirmar.</p>
      </section>
    );
  }

  const chip = (ativo: boolean) => `rounded-xl border-[1.5px] px-3.5 py-2 text-left text-[13px] font-bold ${ativo ? "border-[#6d5be0] bg-[#ece9fc] text-[#3d2fa3]" : "border-[#e3dccf] bg-white"}`;

  return (
    <div className="mt-5 flex flex-col gap-5">
      <section>
        <h2 className="mb-2 text-[14px] font-extrabold">1. Qual serviço?</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {servicos.map((x) => (
            <button key={x.id} type="button" aria-pressed={servico === x.id} className={chip(servico === x.id)} onClick={() => { setServico(x.id); buscar(x.id, prof, dia); }}>
              {x.nome}
              <span className="block text-[12px] font-normal text-[#6b6577]">{x.duracao} min{x.preco > 0 ? ` · ${brl(x.preco)}` : ""}</span>
            </button>
          ))}
        </div>
      </section>

      {profissionais.length > 1 && (
        <section>
          <h2 className="mb-2 text-[14px] font-extrabold">2. Com quem?</h2>
          <div className="flex flex-wrap gap-2">
            {[{ id: null as string | null, nome: "Tanto faz" }, ...profissionais].map((p) => (
              <button key={p.id ?? "qualquer"} type="button" aria-pressed={prof === p.id} className={chip(prof === p.id)} onClick={() => { setProf(p.id); buscar(servico, p.id, dia); }}>{p.nome}</button>
            ))}
          </div>
        </section>
      )}

      {servico && (
        <section>
          <h2 className="mb-2 text-[14px] font-extrabold">{profissionais.length > 1 ? "3" : "2"}. A partir de quando?</h2>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {dias.map((d) => (
              <button key={d.id} type="button" aria-pressed={dia === d.id} className={`${chip(dia === d.id)} shrink-0 capitalize`} onClick={() => { setDia(d.id); buscar(servico, prof, d.id); }}>{d.rot}</button>
            ))}
          </div>
          <div className="mt-3">
            {indo && !horarios ? (
              <p className="text-[13px] text-[#6b6577]">Buscando horários…</p>
            ) : horarios && horarios.length === 0 ? (
              <p className="rounded-xl bg-[#f5efe4] px-4 py-4 text-center text-[13px]">Sem horários livres nesse período. Tente outro dia ou chame no WhatsApp.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(horarios ?? []).map((h) => {
                  const q = new Date(h.data_hora);
                  const ativo = escolhido?.data_hora === h.data_hora && escolhido.professional_id === h.professional_id;
                  return (
                    <button key={`${h.data_hora}-${h.professional_id}`} type="button" aria-pressed={ativo} className={chip(ativo)} onClick={() => setEscolhido(h)}>
                      <span className="block text-[11.5px] font-normal capitalize text-[#6b6577]">{q.toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit" })}</span>
                      {q.toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" })}
                      {h.professional_nome && <span className="block text-[11.5px] font-normal text-[#6b6577]">{h.professional_nome}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {escolhido && (
        <form
          className="flex flex-col gap-2.5 rounded-2xl border border-[#e3dccf] bg-white px-4 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            setErro("");
            iniciar(async () => {
              const r = await marcarHorario({ codigo, servicoId: servico!, profissionalId: escolhido.professional_id, dataHora: escolhido.data_hora, nome, telefone: tel });
              if (r.ok) setFeito(true);
              else {
                setErro(r.erro ?? "Não deu certo. Tente de novo.");
                buscar(servico, prof, dia);
              }
            });
          }}
        >
          <h2 className="text-[14px] font-extrabold">Seus dados</h2>
          <label className="text-[12.5px] font-bold">Nome<input required minLength={2} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" className="mt-1 w-full rounded-lg border border-[#e3dccf] px-3 py-2 text-[14px] font-normal" /></label>
          <label className="text-[12.5px] font-bold">WhatsApp com DDD<input required inputMode="tel" maxLength={20} value={tel} onChange={(e) => setTel(e.target.value)} autoComplete="tel" placeholder="11 91234-5678" className="mt-1 w-full rounded-lg border border-[#e3dccf] px-3 py-2 text-[14px] font-normal" /></label>
          <button type="submit" disabled={indo} className="mt-1 rounded-xl bg-[#6d5be0] px-4 py-3 text-[14.5px] font-extrabold text-white disabled:opacity-60">{indo ? "Marcando…" : "Confirmar horário"}</button>
        </form>
      )}

      {erro && <p role="alert" className="rounded-lg bg-[#fdece9] px-3 py-2 text-[13px] font-semibold text-[#c93a28]">{erro}</p>}
    </div>
  );
}

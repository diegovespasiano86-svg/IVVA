"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Check, FlaskConical } from "lucide-react";
import type { Guia } from "@/lib/guia-robo";
import Organizador from "./organizador";
import { removerExemplos } from "./organizar-actions";

const PERGUNTAS_TESTE = [
  "Oi! O que vocês vendem e quanto custa?",
  "Vocês estão abertos no sábado? Até que horas?",
  "Aceitam Pix e cartão?",
  "Onde vocês ficam? Vocês entregam?",
  "Quero falar com uma pessoa",
];

/** A Ivva acompanha o dono: comemora o que já entrou, pergunta o que falta (um assunto por vez) e leva à simulação. */
export default function GuiaIvva({ guia, geral }: { guia: Guia; geral?: { pct: number; href: string; falta: string } }) {
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [pulados, setPulados] = useState<string[]>([]);
  const [removendo, remover] = useTransition();

  const faltando = guia.passos.filter((p) => !p.feito);
  const essenciais = faltando.filter((p) => p.essencial).length;
  const feitos = guia.passos.length - faltando.length;
  const pct = Math.round((feitos / guia.passos.length) * 100);
  const atual = faltando.find((p) => p.id === escolhido) ?? faltando.find((p) => !pulados.includes(p.id)) ?? faltando[0];

  const fala = !guia.temAlgo
    ? "Oi, eu sou a Ivva! Cole as informações do seu negócio ou envie um arquivo: eu separo tudo para você. Se preferir, responda uma pergunta por vez aqui embaixo."
    : faltando.length === 0
      ? geral
        ? `Base completa! Mas o cadastro do negócio está em ${geral.pct}%: falta ${geral.falta}. Até chegar a 100% o robô pode errar.`
        : "Parabéns, seu robô está completo! Agora é hora de testar como se fosse um cliente."
      : essenciais === 0
        ? `Parabéns, o essencial está pronto! Já dá para simular. Com ${faltando.length === 1 ? "mais 1 assunto" : `mais ${faltando.length} assuntos`} seu robô fica ainda melhor.`
        : `Percebi que você já colocou informações, parabéns! Ainda ${essenciais === 1 ? "falta 1 assunto essencial" : `faltam ${essenciais} assuntos essenciais`} para deixar seu robô redondo.`;

  return (
    <section className="card mb-5 px-5 py-4" aria-label="Orientação da Ivva">
      <div className="flex items-start gap-3.5">
        <Image src="/vi/vi-128.webp" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-full border-2 border-purple/30 object-cover" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold leading-snug">{fala}</p>
          <div className="mt-2 flex items-center gap-2.5">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-soft" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-[#2fbf9f] via-[#8b7fe8] to-[#ff6b5b]" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[12px] font-extrabold text-ink-soft">{geral ? `Base ${pct}%` : `${pct}%`}</span>
          </div>
          {geral && (
            <p className="mt-1.5 text-[12px] font-semibold text-ink-soft">
              Cadastro do negócio (Implantação): <b>{geral.pct}%</b> ·{" "}
              <Link href={geral.href} className="text-purple underline">continuar: {geral.falta} →</Link>
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {guia.passos.map((p) =>
              p.feito ? (
                <span key={p.id} className="badge badge-success">
                  <Check size={11} /> {p.titulo}
                </span>
              ) : (
                <button key={p.id} type="button" onClick={() => setEscolhido(p.id)} className={`badge cursor-pointer ${p.id === atual?.id ? "badge-brand" : p.essencial ? "badge-warn" : "badge-neutral"}`}>
                  {p.titulo}
                </button>
              ),
            )}
          </div>
        </div>
      </div>

      {guia.exemplosGenericos > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-amber/40 bg-amber/5 px-3.5 py-2.5">
          <p className="text-[12.5px]">
            Há {guia.exemplosGenericos} {guia.exemplosGenericos === 1 ? "texto de exemplo" : "textos de exemplo"} do modelo do seu ramo. O robô não usa exemplos: use como ideia, edite o que for verdade no seu negócio (aí passa a valer) e apague o resto.
          </p>
          <button type="button" disabled={removendo} onClick={() => remover(async () => removerExemplos())} className="btn btn-secondary btn-sm">
            {removendo ? "Apagando…" : "Apagar exemplos"}
          </button>
        </div>
      )}

      {guia.camposEmBranco > 0 && (
        <p className="mt-3 rounded-[10px] border border-amber/40 bg-amber/5 px-3.5 py-2.5 text-[12.5px]">
          Há campos escritos como “[preencher]” na sua base. Abra o bloco, complete ou apague, para o robô não repetir isso ao cliente.
        </p>
      )}

      {atual && (
        <div className="mt-3 rounded-[12px] border border-border bg-surface-soft px-4 py-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[14px] font-extrabold">{atual.pergunta}</p>
              <p className="text-[12.5px] text-ink-soft">Dica: {atual.dica}</p>
              <p className="text-[12px] italic text-ink-faint">Ex.: “{atual.exemplo}”</p>
            </div>
            {faltando.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const resto = faltando.filter((p) => p.id !== atual.id && !pulados.includes(p.id));
                  setPulados(resto.length ? [...pulados, atual.id] : [atual.id]);
                  setEscolhido(null);
                }}
                className="btn btn-ghost btn-sm"
              >
                Pular por agora
              </button>
            )}
          </div>
          <div className="mt-2">
            <Organizador key={atual.id} pergunta={atual.pergunta} placeholder="Responda com as suas palavras…" linhas={3} permitirArquivo={false} />
          </div>
        </div>
      )}

      <details className="mt-3" open={essenciais === 0}>
        <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-bold text-purple">
          <FlaskConical size={15} /> Depois de preencher: simule e calibre
        </summary>
        <div className="mt-2 text-[12.5px] text-ink-soft">
          <p>Faça estas perguntas no simulador. Se uma resposta sair errada, clique em 👎, escreva a certa e ela entra na base.</p>
          <ol className="mt-1.5 list-decimal pl-5">
            {PERGUNTAS_TESTE.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
          <Link href="/robo/simulador" className="btn btn-primary btn-md mt-2.5">
            Testar o robô
          </Link>
        </div>
      </details>
    </section>
  );
}

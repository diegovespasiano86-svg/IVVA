"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { removerPush, salvarPush } from "@/app/(app)/pedidos/push-actions";

const CHAVE = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function chaveEmBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Liga os avisos de pedido no aparelho (celular, tablet ou computador), mesmo com o app fechado. */
export default function AtivarPush() {
  const [estado, setEstado] = useState<"carregando" | "indisponivel" | "desligado" | "ligado" | "bloqueado">("carregando");
  const [erro, setErro] = useState("");

  useEffect(() => {
    (async () => {
      if (!CHAVE || !("serviceWorker" in navigator) || !("PushManager" in window)) return setEstado("indisponivel");
      if (Notification.permission === "denied") return setEstado("bloqueado");
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const sub = await reg.pushManager.getSubscription();
        setEstado(sub ? "ligado" : "desligado");
      } catch {
        setEstado("indisponivel");
      }
    })();
  }, []);

  async function ligar() {
    setErro("");
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") return setEstado(permissao === "denied" ? "bloqueado" : "desligado");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(CHAVE!) });
      const j = sub.toJSON();
      const ok = await salvarPush({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
      if (!ok) throw new Error("salvar");
      setEstado("ligado");
    } catch {
      setErro("Não consegui ligar os avisos neste aparelho. No iPhone, primeiro adicione o app à tela de início.");
    }
  }

  async function desligar() {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await removerPush(sub.endpoint);
        await sub.unsubscribe();
      }
    } catch {}
    setEstado("desligado");
  }

  if (estado === "carregando" || estado === "indisponivel") return null;
  return (
    <>
      {estado === "ligado" ? (
        <button type="button" onClick={desligar} className="btn btn-secondary btn-sm" title="Avisos de pedido ligados neste aparelho. Toque para desligar.">
          <Smartphone size={14} /> Avisos no aparelho: ligados
        </button>
      ) : estado === "bloqueado" ? (
        <span className="text-[12px] text-ink-faint">Avisos bloqueados: libere nas configurações do navegador.</span>
      ) : (
        <button type="button" onClick={ligar} className="btn btn-primary btn-sm">
          <Smartphone size={14} /> Avisar neste aparelho
        </button>
      )}
      {erro && <span role="alert" className="w-full text-[12px] font-semibold text-coral">{erro}</span>}
    </>
  );
}

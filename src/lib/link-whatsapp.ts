/** Link para abrir a conversa no WhatsApp já com o texto (usado no servidor e na tela). */
export function linkWhatsapp(telefone: string | null | undefined, texto: string): string | null {
  const so = (telefone ?? "").replace(/\D/g, "");
  if (so.length < 10) return null;
  const numero = so.length <= 11 ? `55${so}` : so;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

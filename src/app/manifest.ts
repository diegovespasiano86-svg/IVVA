import type { MetadataRoute } from "next";

// Faz o ivva poder ser instalado no celular e no tablet (ícone na tela inicial, abre sem a barra do navegador).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ivva",
    short_name: "ivva",
    description: "Recepção com IA no WhatsApp: conversas, pedidos e agenda do seu negócio.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#6d5be0",
    lang: "pt-BR",
    icons: [
      { src: "/pwa/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/pwa/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/pwa/icone-mascarado-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Pedidos", short_name: "Pedidos", url: "/pedidos" }],
  };
}

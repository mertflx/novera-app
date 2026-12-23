import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Novera",
    short_name: "Novera",
    description: "Kişisel asistan: dersler, görevler, notlar ve gün özeti.",
    lang: "tr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0a0f1f",
    theme_color: "#0a0f1f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Görevler", url: "/gorevler" },
      { name: "Notlar", url: "/gorevler?sekme=notlar" },
    ],
  };
}

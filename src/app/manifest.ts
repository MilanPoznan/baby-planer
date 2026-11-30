import type { MetadataRoute } from "next";
import { messages } from "@/i18n";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: messages.app.name,
    short_name: messages.app.shortName,
    description: messages.app.description,
    lang: "sr",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#4f8a5b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

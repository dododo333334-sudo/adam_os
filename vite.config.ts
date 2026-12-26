import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
const base = "/adam_os/";
export default defineConfig({
  base,
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["muscles.webp", "lake.webp", "logo.svg", "192.png", "512.png"],
      manifest: {
        scope: base,
        lang: "zh-TW",
        start_url: base,
        name: "Adam OS",
        short_name: "Adam OS",
        theme_color: "#3977ef",
        background_color: "#f6f8fc",
        display: "standalone",
        icons: [192, 512].map((n) => ({
          src: base + n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
        })),
      },
    }),
  ],
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["lake.webp", "logo.svg"],
      manifest: {
        name: "Adam OS",
        short_name: "Adam OS",
        theme_color: "#3977ef",
        background_color: "#f6f8fc",
        display: "standalone",
        icons: [192, 512].map((n) => ({
          src: "/" + n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
        })),
      },
    }),
  ],
});

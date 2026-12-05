import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig(({ mode }) => ({
  plugins: mode === "workers" ? [cloudflare()] : [],
  server:
    mode === "workers" ? {} : { proxy: { "/api": "http://127.0.0.1:3001" } },
  build: { sourcemap: false },
}));

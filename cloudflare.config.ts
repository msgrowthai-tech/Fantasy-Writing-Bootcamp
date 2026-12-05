import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "fwb-command-center",
    entrypoint: "./server/worker.js",
    compatibilityDate: "2026-11-27",
    compatibilityFlags: ["nodejs_compat", "enable_nodejs_http_server_modules"],
    domains: ["sydapp.jedherne.com"],
    workersDev: false,
    previewUrls: false,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: true,
    },
    env: {
      ASSETS: bindings.assets(),
      COMMAS_PAYMENTS_ENABLED: bindings.text("true"),
      // Add optional iClosed and Airwallex secrets to the Worker when connecting them.
      SUPABASE_URL: bindings.text("https://tmqzvavoknokdydgskew.supabase.co"),
      SUPABASE_PUBLISHABLE_KEY: bindings.secret(),
      SUPABASE_SERVICE_ROLE_KEY: bindings.secret(),
    },
    observability: { enabled: true, traces: { enabled: true } },
  },
});

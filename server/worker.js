import { createServer } from "node:http";
import { httpServerHandler } from "cloudflare:node";
import { env } from "cloudflare:workers";
import { createApp } from "./app.js";

const productionOrigin = "https://sydapp.jedherne.com";
const api = httpServerHandler(
  createServer(
    createApp({
      env: {
        APP_ORIGIN: productionOrigin,
        SUPABASE_URL: env.SUPABASE_URL,
        COMMAS_PAYMENTS_ENABLED: env.COMMAS_PAYMENTS_ENABLED,
        INTEGRATION_ENCRYPTION_KEY: env.INTEGRATION_ENCRYPTION_KEY,
        ICLOSED_API_KEY: env.ICLOSED_API_KEY,
        AIRWALLEX_CLIENT_ID: env.AIRWALLEX_CLIENT_ID,
        AIRWALLEX_API_KEY: env.AIRWALLEX_API_KEY,
        SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_PUBLISHABLE_KEY,
        SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      },
      required: true,
      secure: true,
      allowlist: "simon@jedherne.com",
      clientIp: (req) => req.get("cf-connecting-ip") || req.ip,
    }),
  ),
);

export default {
  fetch(request, bindings, ctx) {
    const url = new URL(request.url);
    if (url.hostname === "sydapp.jedherne.com" && url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url, 308);
    }
    if (
      url.pathname === "/healthz" ||
      url.pathname === "/api" ||
      url.pathname.startsWith("/api/")
    ) {
      return api.fetch(request, bindings, ctx);
    }
    return bindings.ASSETS.fetch(request);
  },
};

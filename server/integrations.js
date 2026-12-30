import { webcrypto } from "node:crypto";
import { readCommasPayments } from "./commas-payments.js";
import { requireRole } from "./roles.js";

const providers = ["commas", "iclosed", "airwallex"];
const airwallex = "https://api.airwallex.com/api/v1";

class ProviderHttpError extends Error {
  constructor(status) {
    super("Provider request failed");
    this.status = status;
  }
}

const iClosedErrors = new Map([
  [400, "iClosed rejected the Deals request (HTTP 400)."],
  [401, "iClosed rejected the API key (HTTP 401). Check that the key is active and paste the full key starting with iclosed_."],
  [403, "iClosed accepted the key but denied Deals access (HTTP 403). Enable Deals read access for the key."],
  [429, "iClosed rate limited this request (HTTP 429). Wait a minute and try again."],
]);

class IntegrationSyncError extends Error {}

async function json(url, options) {
  let response;
  try {
    response = await fetch(url, {
      ...options, redirect: "error", signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new IntegrationSyncError("Could not reach iClosed before the request ended. Try again in a minute.");
  }
  if (!response.ok) throw new ProviderHttpError(response.status);
  try {
    return await response.json();
  } catch {
    throw new IntegrationSyncError("iClosed returned a response the app could not read as JSON.");
  }
}

async function airwallexJson(path, options, step) {
  let response;
  try {
    response = await fetch(airwallex + path, {
      ...options,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new IntegrationSyncError(timedOut
      ? `The Airwallex ${step} request timed out.`
      : `The Command Center could not reach Airwallex for ${step}.`);
  }
  if (response.status >= 300 && response.status < 400)
    throw new IntegrationSyncError(`Airwallex redirected the ${step} request (HTTP ${response.status}).`);
  if (!response.ok) {
    const code = response.status;
    const hint = step === "login" && (code === 400 || code === 401)
      ? " Use the production Client ID and API key from the same scoped key."
      : code === 403
        ? " Check the key’s account scope, Balances Read permission, and IP allowlist."
        : code === 429 ? " Wait a minute and try again." : "";
    throw new IntegrationSyncError(`Airwallex ${step} failed (HTTP ${code}).${hint}`);
  }
  try {
    return await response.json();
  } catch {
    throw new IntegrationSyncError(`Airwallex returned an unreadable ${step} response (HTTP ${response.status}).`);
  }
}

async function encryptedCredentials(secret, provider, value, decrypt = false) {
  const encoder = new TextEncoder();
  const material = await webcrypto.subtle.importKey(
    "raw", encoder.encode(secret), "HKDF", false, ["deriveKey"],
  );
  const key = await webcrypto.subtle.deriveKey({
    name: "HKDF",
    hash: "SHA-256",
    salt: encoder.encode("fwb-integrations"),
    info: encoder.encode(provider),
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  if (decrypt) {
    const [iv, tag, ciphertext] = value.split(".").map((part) => Buffer.from(part, "base64url"));
    const clear = await webcrypto.subtle.decrypt(
      { name: "AES-GCM", iv }, key, Buffer.concat([ciphertext, tag]),
    );
    return JSON.parse(new TextDecoder().decode(clear));
  }
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const encoded = new Uint8Array(await webcrypto.subtle.encrypt(
    { name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(value)),
  ));
  const tag = encoded.slice(-16);
  const ciphertext = encoded.slice(0, -16);
  return [iv, tag, ciphertext].map((part) => Buffer.from(part).toString("base64url")).join(".");
}

async function pull(provider, credentials, db) {
  const now = new Date();
  const until = now.toISOString();
  const from = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  if (provider === "commas") {
    const rows = (await readCommasPayments(db, { since: from }))
      .filter((row) => Date.parse(row.paid_at) <= now.getTime());
    return {
      count: rows.length,
      gross: rows.reduce((total, row) => total + Math.round(Number(row.gross_amount) * 100), 0) / 100,
      missingSettlement: rows.filter((row) => row.net_received == null).length,
    };
  }
  if (provider === "iclosed") {
    const deals = new Map();
    for (let page = 0; page < 10; page++) {
      const query = new URLSearchParams({
        transactionType: "WON", limit: "200", page: String(page), timeFrom: from, timeTo: until,
      });
      const body = await json("https://public.api.iclosed.io/v1/deals?" + query, {
        headers: { Authorization: "Bearer " + credentials.apiKey, Accept: "application/json" },
      });
      const data = body?.data ?? body;
      const rows = Array.isArray(data) ? data : data?.deals;
      if (!Array.isArray(rows))
        throw new IntegrationSyncError("iClosed replied, but its response did not include a Deals list.");
      for (const { id, time, value } of rows) {
        const validId = (typeof id === "string" && id.trim()) || Number.isSafeInteger(id);
        if (!validId)
          throw new IntegrationSyncError("iClosed returned a deal without a usable ID. The last saved sync is intact.");
        deals.set(String(id), { id, time, value: Number.isFinite(Number(value)) && value != null ? Number(value) : null });
      }
      const reportedCount = data?.count ?? body?.count;
      const total = typeof reportedCount === "number" || (typeof reportedCount === "string" && /^\d+$/.test(reportedCount))
        ? Number(reportedCount) : null;
      if ((Number.isSafeInteger(total) && deals.size >= total) ||
          (total === null && rows.length < 200))
        return { won: deals.size, deals: [...deals.values()] };
      if (rows.length === 0)
        throw new IntegrationSyncError("iClosed reported more deals than it returned. Try again to finish the sync.");
    }
    throw new IntegrationSyncError("iClosed did not return all Deals pages within the sync limit.");
  }
  const session = await airwallexJson("/authentication/login", {
    method: "POST",
    headers: {
      "x-client-id": credentials.clientId,
      "x-api-key": credentials.apiKey,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: "{}",
  }, "login");
  if (typeof session.token !== "string" || !session.token) throw new IntegrationSyncError("Airwallex login succeeded without returning an access token.");
  const balances = await airwallexJson("/balances/current?account_type=cash", {
    headers: { Authorization: "Bearer " + session.token, Accept: "application/json" },
  }, "balance lookup");
  if (!Array.isArray(balances) || balances.some((row) =>
    !/^[A-Z]{3}$/.test(row.currency) ||
    !Number.isFinite(row.available_amount) || !Number.isFinite(row.pending_amount)))
    throw new IntegrationSyncError("Airwallex accepted the key but returned an unexpected balance format.");
  return { balances: balances.map((row) => ({
    currency: row.currency, available: row.available_amount, pending: row.pending_amount,
  })) };
}

export function installIntegrations(app, db, env) {
  const owner = requireRole("owner");
  const secret = env.INTEGRATION_ENCRYPTION_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const prefix = "fwb-integration-";
  const table = () => db.from("source_snapshots");
  const defaults = {
    commas: env.COMMAS_PAYMENTS_ENABLED === "true" ? {} : null,
    iclosed: env.ICLOSED_API_KEY ? { apiKey: env.ICLOSED_API_KEY } : null,
    airwallex: env.AIRWALLEX_API_KEY && env.AIRWALLEX_CLIENT_ID
      ? { apiKey: env.AIRWALLEX_API_KEY, clientId: env.AIRWALLEX_CLIENT_ID } : null,
  };

  function summary(provider, row) {
    const { checkedAt, metrics, credentials } = row?.payload || {};
    if (!metrics) return { status: credentials || (db && defaults[provider]) ? "ready" : "setup" };
    const { deals, ...publicMetrics } = metrics;
    return { status: "connected", checkedAt, ...publicMetrics };
  }

  app.get("/api/integrations", owner, async (_req, res) => {
    try {
      const rows = db ? await table().select("id,payload").in("id", providers.map((id) => prefix + id)) : {};
      if (rows.error) throw rows.error;
      res.json(Object.fromEntries(providers.map((id) =>
        [id, summary(id, rows.data?.find((row) => row.id === prefix + id))])));
    } catch {
      res.status(503).json({ error: "Could not load saved integration data." });
    }
  });

  app.post("/api/integrations/:provider/:action", owner, async (req, res) => {
    const { provider, action } = req.params;
    const origin = env.APP_ORIGIN || req.protocol + "://" + req.get("host");
    if (req.get("origin") !== origin || !req.is("application/json")) return res.sendStatus(403);
    if (!providers.includes(provider) || !["connect", "sync"].includes(action) ||
        (provider === "commas" && action === "connect")) return res.sendStatus(404);
    if (!db || !secret) return res.status(503).json({ error: "Integration storage is unavailable." });
    const id = prefix + provider;
    let row;
    let credentials;
    try {
      const result = await table().select("payload,imported_at").eq("id", id).maybeSingle();
      if (result.error) throw result.error;
      row = result.data;
      if (action === "connect") {
        const apiKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : null;
        const clientId = typeof req.body?.clientId === "string" ? req.body.clientId.trim() : null;
        if (typeof apiKey !== "string" || !/^[!-~]{8,1000}$/.test(apiKey) ||
          (provider === "iclosed" && !apiKey.startsWith("iclosed_")) ||
          (provider === "airwallex" && (typeof clientId !== "string" || !/^[!-~]{1,200}$/.test(clientId))))
          return res.status(400).json({ error: provider === "iclosed"
            ? "Paste the full iClosed API key starting with iclosed_, without the Bearer prefix."
            : "Check the credential format and try again." });
        credentials = provider === "airwallex" ? { apiKey, clientId } : { apiKey };
      } else {
        credentials = row?.payload.credentials
          ? await encryptedCredentials(secret, provider, row.payload.credentials, true)
          : defaults[provider];
      }
    } catch {
      return res.status(503).json({ error: "Could not read the connection. Reconnect if the key changed." });
    }
    if (!credentials) return res.status(409).json({ error: "Connect this provider first." });
    let metrics;
    try {
      metrics = await pull(provider, credentials, db);
    } catch (error) {
      const message = provider === "iclosed"
        ? (error instanceof ProviderHttpError &&
          (iClosedErrors.get(error.status) || `iClosed returned HTTP ${error.status}. Try again shortly.`)) ||
          (error instanceof IntegrationSyncError && error.message) ||
          "The iClosed Deals response could not be processed. Your last saved sync is intact."
        : provider === "airwallex" && error instanceof IntegrationSyncError
          ? error.message
          : "The provider could not be read. Check the key, read permissions, and provider status.";
      return res.status(502).json({ error: message });
    }
    let savedCredentials = row?.payload.credentials;
    if (action === "connect") {
      try {
        savedCredentials = await encryptedCredentials(secret, provider, credentials);
      } catch {
        return res.status(503).json({ error: "The provider responded, but the Command Center could not encrypt the connection." });
      }
    }
    try {
      const checkedAt = new Date().toISOString();
      const payload = { metrics, checkedAt, credentials: savedCredentials };
      const update = { payload, imported_at: checkedAt };
      const result = row
        ? await table().update(update).eq("id", id).eq("imported_at", row.imported_at).select("id")
        : await table().insert({ id, ...update }).select("id");
      if (result.error?.code === "23505" || (!result.error && !result.data?.length))
        return res.status(409).json({ error: "This connection changed during sync. Try again." });
      if (result.error?.code === "42501")
        return res.status(503).json({ error: "Supabase denied permission to save the integration (42501)." });
      if (result.error) throw result.error;
      res.json(summary(provider, { payload }));
    } catch {
      res.status(503).json({ error: "The provider responded, but Supabase could not save the sync." });
    }
  });
}

import { readCommasPayments } from "./commas-payments.js";
import { requireRole } from "./roles.js";

const day = 86_400_000;
const airwallexApi = "https://api.airwallex.com/api/v1";

async function providerJson(url, options) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Provider request failed.");
  return response.json();
}

export function installIntegrations(app, db, env) {
  let airwallexToken;
  let activeCheck;

  async function readAirwallex() {
    if (!airwallexToken || Date.parse(airwallexToken.expires_at) <= Date.now() + 60_000) {
      const session = await providerJson(airwallexApi + "/authentication/login", {
        method: "POST",
        headers: { "x-client-id": env.AIRWALLEX_CLIENT_ID, "x-api-key": env.AIRWALLEX_API_KEY },
      });
      if (!session.token || !Number.isFinite(Date.parse(session.expires_at)))
        throw new Error("Invalid Airwallex token response.");
      airwallexToken = session;
    }
    let balances;
    try {
      balances = await providerJson(airwallexApi + "/balances/current?account_type=cash", {
        headers: { Authorization: "Bearer " + airwallexToken.token },
      });
    } catch (error) {
      airwallexToken = undefined;
      throw error;
    }
    if (!Array.isArray(balances) || balances.some((row) =>
      !/^[A-Z]{3}$/.test(row.currency) ||
      !Number.isFinite(row.available_amount) ||
      !Number.isFinite(row.pending_amount)
    )) throw new Error("Invalid Airwallex balance response.");
    return { balances: balances.map((row) => ({
      currency: row.currency,
      available: row.available_amount,
      pending: row.pending_amount,
    })) };
  }

  async function check(enabled, read) {
    if (!enabled) return { status: "setup" };
    try {
      const summary = await read();
      return { status: "connected", checkedAt: new Date().toISOString(), ...summary };
    } catch {
      return { status: "error", checkedAt: new Date().toISOString() };
    }
  }

  async function refresh() {
    const now = Date.now();
    const from = new Date(now - 30 * day).toISOString();
    const until = new Date(now).toISOString();
    const [commas, iclosed, airwallex] = await Promise.all([
      check(db && env.COMMAS_PAYMENTS_ENABLED === "true", async () => {
        const rows = await readCommasPayments(db, { since: from });
        const recent = rows.filter((row) => Date.parse(row.paid_at) <= now);
        return {
          count: recent.length,
          gross: recent.reduce((total, row) => total + Math.round(Number(row.gross_amount) * 100), 0) / 100,
          missingSettlement: recent.filter((row) => row.net_received == null).length,
        };
      }),
      check(env.ICLOSED_API_KEY, async () => {
        const query = new URLSearchParams({
          transactionType: "WON", limit: "1", timeFrom: from, timeTo: until,
        });
        const result = await providerJson("https://public.api.iclosed.io/v1/deals?" + query, {
          headers: { Authorization: "Bearer " + env.ICLOSED_API_KEY },
        });
        if (!Number.isSafeInteger(result.data?.count) || result.data.count < 0)
          throw new Error("Invalid iClosed deal count.");
        return { won: result.data.count };
      }),
      check(env.AIRWALLEX_CLIENT_ID && env.AIRWALLEX_API_KEY, readAirwallex),
    ]);
    return { commas, iclosed, airwallex };
  }

  app.get("/api/integrations", requireRole("owner"), async (_req, res) => {
    activeCheck ??= refresh().finally(() => { activeCheck = undefined; });
    res.json(await activeCheck);
  });
}

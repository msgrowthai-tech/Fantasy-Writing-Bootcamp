import { test } from "node:test";
import assert from "node:assert/strict";
import { installIntegrations } from "../server/integrations.js";

function handler(env, db = null) {
  let route;
  installIntegrations({ get(path, owner, read) {
    assert.equal(path, "/api/integrations");
    route = { owner, read };
  } }, db, env);
  return route;
}

test("integration checks are owner-only and identify missing setup", async () => {
  const route = handler({});
  let denied;
  route.owner({ staff: { role: "sales" } }, {
    status(code) { denied = code; return this; }, json() {},
  }, () => assert.fail("Sales users cannot read integration summaries"));
  assert.equal(denied, 403);
  await route.read({}, { json: (data) => assert.deepEqual(data, {
    commas: { status: "setup" }, iclosed: { status: "setup" }, airwallex: { status: "setup" },
  }) });
});

test("provider results remain independent and only summaries reach the browser", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "error");
    if (url.includes("iclosed.io")) {
      assert.equal(options.headers.Authorization, "Bearer iclosed_fixture");
      assert.equal(new URL(url).searchParams.get("transactionType"), "WON");
      return Response.json({ data: { count: 6, deals: [{ id: 99 }] } });
    }
    if (url.endsWith("/authentication/login")) {
      assert.equal(options.method, "POST");
      return Response.json({ token: "private", expires_at: new Date(Date.now() + 600_000).toISOString() });
    }
    assert.equal(options.headers.Authorization, "Bearer private");
    return Response.json({}, { status: 403 });
  });
  const db = {
    from(name) {
      assert.equal(name, "fwb_commas_payments");
      return {
        select() { return this; }, gte() { return this; }, order() { return this; },
        range: async () => ({ data: [{ paid_at: new Date().toISOString(), gross_amount: "123.45", net_received: null }] }),
      };
    },
  };
  const route = handler({
    ICLOSED_API_KEY: "iclosed_fixture", AIRWALLEX_API_KEY: "fixture",
    AIRWALLEX_CLIENT_ID: "fixture", COMMAS_PAYMENTS_ENABLED: "true",
  }, db);
  await route.read({}, { json: (data) => {
    assert.equal(data.commas.gross, 123.45);
    assert.equal(data.commas.missingSettlement, 1);
    assert.equal(data.iclosed.won, 6);
    assert.equal(data.airwallex.status, "error");
    assert.doesNotMatch(JSON.stringify(data), /private|fixture|deals/);
  } });
});

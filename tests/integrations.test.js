import { test } from "node:test";
import assert from "node:assert/strict";
import { installIntegrations } from "../server/integrations.js";

test("only owners can read and change integrations, and mutations require same origin", async () => {
  let get, post;
  installIntegrations({ get(_path, owner) { get = owner; }, post(_path, owner, run) { post = { owner, run }; } }, null, {});
  const response = {
    status(code) { this.code = code; return this; },
    sendStatus(code) { this.code = code; }, json() {},
  };
  for (const guard of [get, post.owner]) {
    guard({ staff: { role: "sales" } }, response, () => assert.fail("Sales user passed owner guard"));
    assert.equal(response.code, 403);
  }
  await post.run({ params: { provider: "iclosed", action: "connect" }, protocol: "https",
    get: () => "foreign", is: () => true }, response);
  assert.equal(response.code, 403);
});

test("connect stores encrypted credentials, reload exposes only metrics, and sync reuses the key", async (t) => {
  const rows = new Map();
  const key = "iclosed_fixture";
  let calls = 0;
  let unavailable = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls++;
    assert.equal(options.headers.Authorization, "Bearer " + key);
    assert.equal(options.redirect, "error");
    assert.equal(new URL(url).searchParams.get("transactionType"), "WON");
    return unavailable ? Response.json({}, { status: 401 }) :
      Response.json({ data: { count: "1", deals: [{ id: "99", value: 4900 }] } });
  });
  const db = { from(table) {
    assert.equal(table, "source_snapshots");
    let id, payload;
    return {
      select() {
        if (!payload) return this;
        rows.set(id || payload.id, payload);
        return { data: [{ id: id || payload.id }] };
      },
      eq(field, value) { if (field === "id") id = value; return this; },
      in() { return { data: [...rows].map(([id, row]) => ({ id, ...row })) }; },
      maybeSingle() { return { data: rows.get(id) }; },
      insert(value) { payload = value; return this; },
      update(value) { payload = value; return this; },
    };
  } };
  let read, mutate;
  const origin = "https://example.test";
  installIntegrations({
    get(_path, _owner, run) { read = run; },
    post(_path, _owner, run) { mutate = run; },
  }, db, { APP_ORIGIN: origin, INTEGRATION_ENCRYPTION_KEY: "fixture encryption key" });
  const res = {
    code: 200, status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
  };
  const req = {
    params: { provider: "iclosed", action: "connect" },
    get: () => origin, is: () => true, body: { apiKey: " " + key + " " },
  };
  await mutate(req, res);
  assert.equal(res.code, 200);
  assert.equal(res.data.won, 1);
  const snapshot = rows.get("fwb-integration-iclosed").payload;
  assert.equal(snapshot.metrics.deals[0].value, 4900);
  assert.doesNotMatch(JSON.stringify(snapshot), /iclosed_fixture/);
  await read({}, res);
  assert.equal(res.data.iclosed.won, 1);
  assert.doesNotMatch(JSON.stringify(res.data), /credentials|deals|iclosed_fixture/);
  req.params.action = "sync";
  req.body = {};
  await mutate(req, res);
  assert.equal(calls, 2);
  assert.equal(res.data.won, 1);
  unavailable = true;
  await mutate(req, res);
  assert.equal(res.code, 502);
  assert.match(res.data.error, /iClosed rejected the API key.*401/);
  await read({}, res);
  assert.equal(res.data.iclosed.won, 1);
});

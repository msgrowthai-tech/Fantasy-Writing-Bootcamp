import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { test } from "node:test";
import { installOperations } from "../server/operations.js";

test("an owner can resolve and reopen a reconciliation issue without altering source data", async () => {
  const app = express();
  const snapshot = {
    asOf: "2026-11-27",
    finance: {
      sheets: {
        Reconciliation: [
          { row: 1, values: ["METRIC", "VALUE"] },
          { row: 2, values: ["Actual bank balance", 0] },
        ],
      },
    },
  };
  const origin = "https://workspace.example.test";
  app.use(express.json(), (req, _res, next) => {
    req.staff = { role: req.get("test-role") || "owner", name: "Owner" };
    next();
  });
  installOperations(app, null, origin, async () => snapshot);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const save = (status, previous, headers = {}) =>
    fetch(base + "/api/reconciliation-reviews", {
      method: "PUT",
      headers: { "Content-Type": "application/json", origin, ...headers },
      body: JSON.stringify({
        id: "test-bank-balance",
        status,
        notes: "Test review",
        previous,
      }),
    });
  try {
    assert.equal(
      (await save("resolved", null, { "test-role": "manager" })).status,
      403,
    );
    assert.equal(
      (await save("resolved", null, { origin: "https://other.example" }))
        .status,
      403,
    );
    const resolved = await (await save("resolved", null)).json();
    assert.equal(resolved.status, "resolved");
    assert.equal((await save("open", null)).status, 409);
    const reopened = await (await save("open", resolved.updated_at)).json();
    assert.equal(reopened.status, "open");
    const decisions = await (
      await fetch(base + "/api/reconciliation-reviews")
    ).json();
    assert.equal(decisions[0].notes, "Test review");
    const source = await (await fetch(base + "/api/operations")).json();
    assert.equal(source.sheets.Reconciliation[0].VALUE, 0);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

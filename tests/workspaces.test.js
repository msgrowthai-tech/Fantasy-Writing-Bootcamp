import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { installAuth } from "../server/auth.js";
import { installEod } from "../server/eod.js";
import { installTracker } from "../server/tracker.js";
import { requireRole } from "../server/roles.js";
import { EOD_FIELDS } from "../shared/eod-fields.js";

test("workspaces enforce ownership of EOD reports, financial data, and coaching reviews", async () => {
  const app = express();
  app.use(express.json());
  const roles = {
    coach: { display_name: "Coach", role: "coach", coach_key: "Beth" },
    sales: { display_name: "Rep", role: "sales", sales_role: "setter" },
    manager: { display_name: "Manager", role: "manager" },
  };
  const writes = [];
  const state = {
    students: [
      { id: "one", coach: "Beth" },
      { id: "two", coach: "Peter" },
    ],
    submissions: [
      { id: "a", studentId: "one", notes: "" },
      { id: "b", studentId: "two", notes: "private" },
    ],
  };
  const db = {
    auth: {
      getUser: async (id) => ({
        data: {
          user: {
            id,
            email: id + "@example.test",
            email_confirmed_at: "2026-01-01",
          },
        },
      }),
    },
    from(table) {
      const filters = {};
      return {
        select() {
          return this;
        },
        eq(column, value) {
          filters[column] = value;
          return this;
        },
        order() {
          return this;
        },
        limit() {
          writes.push({ read: filters });
          return { data: [] };
        },
        maybeSingle() {
          return {
            data:
              table === "fwb_staff_profiles"
                ? roles[filters.user_id]
                : { revision: 1 },
          };
        },
        single() {
          return { data: { revision: 0, state: structuredClone(state) } };
        },
        update(update) {
          writes.push({ update });
          return this;
        },
        upsert(record) {
          writes.push({ record });
          return {};
        },
      };
    },
  };
  const origin = "https://workspace.example.test";
  installAuth(app, {
    db,
    required: true,
    allowlist: "owner@example.test",
    env: { APP_ORIGIN: origin },
  });
  installEod(app, db, origin, () => ({ today: "2026-11-30", hour: 19 }));
  app.use("/api/tracker", requireRole("owner", "coach"));
  installTracker(app, db, origin);
  app.get("/api/dashboard", requireRole("owner"), (_req, res) =>
    res.json({ private: true }),
  );
  app.get("/api/sales-report", requireRole("owner", "manager"), (_req, res) =>
    res.json({ private: true }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const request = (id, path, options = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      ...options,
      headers: {
        cookie: `fwb_session=${id}`,
        origin,
        "content-type": "application/json",
      },
    });
  try {
    assert.equal((await request("other", "dashboard")).status, 401);
    for (const role of ["sales", "coach", "manager"])
      assert.equal((await request(role, "dashboard")).status, 403);
    assert.equal((await request("owner", "dashboard")).status, 200);
    assert.equal((await request("sales", "sales-report")).status, 403);
    assert.equal((await request("manager", "sales-report")).status, 200);
    assert.equal((await request("sales", "tracker")).status, 403);
    const coach = await (await request("coach", "tracker")).json();
    assert.deepEqual(
      coach.state.submissions.map(({ id }) => id),
      ["a"],
    );
    const review = (id) =>
      request("coach", "tracker/review", {
        method: "PATCH",
        body: JSON.stringify({
          id,
          revision: 0,
          status: "Complete",
          notes: "Reviewed",
        }),
      });
    assert.equal((await review("b")).status, 404);
    assert.equal(writes.length, 0);
    assert.equal((await review("a")).status, 200);
    assert.equal(
      writes[0].update.state.submissions[0].feedbackStatus,
      "Complete",
    );
    assert.equal(writes[0].update.state.submissions[1].notes, "private");
    assert.equal(
      (await request("coach", "tracker", { method: "PUT", body: "{}" })).status,
      403,
    );
    assert.equal((await request("sales", "eod/checklist")).status, 403);
    assert.equal(
      (await request("sales", "eod/mine?user_id=someone-else")).status,
      200,
    );
    assert.deepEqual(writes[1].read, { user_id: "sales" });
    const day = "2026-11-30";
    const payload = {
      date: day,
      metrics: Object.fromEntries(
        Object.keys(EOD_FIELDS.setter).map((key) => [key, 0]),
      ),
      notes: "",
      user_id: "other",
      sales_role: "closer",
    };
    const result = await request("sales", "eod/mine", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    assert.equal(result.status, 200);
    assert.equal(writes[2].record.user_id, "sales");
    assert.equal(writes[2].record.sales_role, "setter");
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

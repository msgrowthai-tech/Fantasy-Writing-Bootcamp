import express from "express";
import { createClient } from "@supabase/supabase-js";
import { mergeCommasPayments, readCommasPayments } from "./commas-payments.js";
import { installOperations } from "./operations.js";
import { requireRole } from "./roles.js";
import { installIntegrations } from "./integrations.js";
import { installEod } from "./eod.js";
import { installTracker } from "./tracker.js";
import { installAuth } from "./auth.js";
import { makeModel, coachPeriods } from "./model.js";

export function createApp({
  env,
  required,
  secure,
  allowlist = env.STAFF_EMAILS || "simon@jedherne.com",
  loadLocalSource,
  clientIp,
}) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });
  const db =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
          auth: { persistSession: false },
        })
      : null;
  app.use((req, res, next) => {
    if (req.path === "/api/tracker" || req.path === "/api/tracker/review")
      return next();
    return express.json({ limit: "4kb" })(req, res, next);
  });
  app.get("/healthz", (req, res) => res.json({ ok: true }));
  installAuth(app, {
    db,
    required,
    allowlist,
    secure,
    env,
    clientIp,
  });
  app.get("/api/workspace", (req, res) => {
    const { name, role, salesRole } = req.staff;
    res.json({ name, role, salesRole });
  });
  installIntegrations(app, db, env);
  installEod(app, db, env.APP_ORIGIN);
  installOperations(app, db, env.APP_ORIGIN, loadLocalSource);
  app.use(
    "/api/tracker",
    requireRole("owner", "coach"),
    express.json({ limit: "4mb" }),
  );
  installTracker(app, db, env.APP_ORIGIN);
  app.get(
    "/api/sales-report",
    requireRole("owner", "manager"),
    async (_req, res) => {
      try {
        if (!db)
          return res
            .status(503)
            .json({ error: "Sales reporting is unavailable in this preview." });
        const { data, error } = await db
          .from("source_snapshots")
          .select("payload")
          .eq("id", "fwb-sales-report-import")
          .single();
        if (error) throw error;
        const result = data.payload;
        for (let offset = 0; ; offset += 500) {
          const page = await db
            .from("fwb_eod_reports")
            .select("user_id,report_date,rep_name,sales_role,metrics")
            .order("report_date")
            .order("user_id")
            .range(offset, offset + 499);
          if (page.error) throw page.error;
          for (const report of page.data) {
            result.sources[report.sales_role].push({
              ...report.metrics,
              row: `${report.user_id}:${report.report_date}`,
              rep: report.rep_name,
              date: report.report_date,
            });
          }
          if (page.data.length < 500) break;
        }
        return res.json(result);
      } catch {
        return res
          .status(503)
          .json({ error: "Sales reporting is temporarily unavailable." });
      }
    },
  );
  app.get("/api/dashboard", requireRole("owner"), async (req, res) => {
    try {
      let source;
      let liveOperations;
      if (db) {
        const current = db
          .from("source_snapshots")
          .select("payload")
          .eq("id", "fwb-operations-sheet")
          .maybeSingle();
        const { data, error } = await db
          .from("source_snapshots")
          .select("payload")
          .eq("id", "fwb-workbook-import")
          .single();
        if (error) throw error;
        source = data.payload;
        const operations = await current;
        if (!operations.error)
          liveOperations = operations.data?.payload?.sheets;
      } else if (loadLocalSource) {
        source = await loadLocalSource();
      } else {
        throw new Error("Supabase is not configured.");
      }
      const model = makeModel(source, {
        reconciliation: liveOperations?.Reconciliation,
      });
      if (db && env.COMMAS_PAYMENTS_ENABLED === "true") {
        mergeCommasPayments(model, await readCommasPayments(db));
      }
      model.storage = db ? "supabase" : "local";
      model.accruals = coachPeriods(model.coachLedger, model.roster);
      res.json(model);
    } catch (e) {
      console.error("Data load failed:", e.message);
      res.status(503).json({
        error:
          "Source data unavailable. Import workbooks or check the Supabase connection.",
      });
    }
  });
  return app;
}

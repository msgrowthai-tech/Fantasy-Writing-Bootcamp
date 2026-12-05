import { requireRole } from "./roles.js";
import { records } from "./model.js";

const sourceTabs = [
  "Team",
  "Students",
  "Coaching Roster",
  "Student Pauses",
  "Settings",
  "Reconciliation",
];
const states = new Set(["open", "in_review", "resolved"]);
const keys = (value) =>
  typeof value === "string" && value.length > 0 && value.length <= 180;
const localReviews = new Map();
const localOverrides = new Map();

export function snapshotOperations(source) {
  return Object.fromEntries(
    sourceTabs.map((name) => [name, records(source, name)]),
  );
}

async function listAll(db, table, columns, key) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from(table)
      .select(columns)
      .order(key)
      .range(offset, offset + 499);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

export function installOperations(app, db, origin, loadLocalSource) {
  const owner = requireRole("owner");
  const sameOrigin = (req, res, next) => {
    if (
      req.get("origin") &&
      req.get("origin") !== origin &&
      (db || req.get("sec-fetch-site") !== "same-origin")
    )
      return res.sendStatus(403);
    next();
  };
  const unavailable = (res) =>
    res
      .status(503)
      .json({ error: "Workspace data is temporarily unavailable." });

  app.get("/api/operations", owner, async (_req, res) => {
    try {
      if (!db) {
        const source = await loadLocalSource();
        return res.json({
          sheets: snapshotOperations(source),
          sourceAsOf: source.asOf,
          profiles: [],
          tracker: { students: [], coaches: [], houses: [] },
          overrides: [...localOverrides.values()],
        });
      }
      const [base, live, tracker, profiles, overrides] = await Promise.all([
        db
          .from("source_snapshots")
          .select("payload")
          .eq("id", "fwb-workbook-import")
          .single(),
        db
          .from("source_snapshots")
          .select("payload,imported_at")
          .eq("id", "fwb-operations-sheet")
          .maybeSingle(),
        db.from("fwb_tracker").select("state").eq("id", true).single(),
        listAll(
          db,
          "fwb_staff_profiles",
          "user_id,display_name,role,sales_role,coach_key,active",
          "user_id",
        ),
        listAll(
          db,
          "fwb_directory_overrides",
          "person_key,active,updated_at",
          "person_key",
        ),
      ]);
      if (base.error || live.error || tracker.error)
        throw base.error || live.error || tracker.error;
      const source = base.data.payload;
      const state = tracker.data.state;
      res.json({
        sheets: {
          ...snapshotOperations(source),
          ...live.data?.payload?.sheets,
        },
        sourceAsOf: source.asOf,
        syncedAt: live.data?.imported_at,
        profiles,
        overrides,
        tracker: {
          students: state.students,
          coaches: state.coaches,
          houses: state.houses,
        },
      });
    } catch {
      unavailable(res);
    }
  });

  app.get("/api/reconciliation-reviews", owner, async (_req, res) => {
    try {
      res.json(
        db
          ? await listAll(db, "fwb_reconciliation_reviews", "*", "issue_id")
          : [...localReviews.values()],
      );
    } catch {
      unavailable(res);
    }
  });

  app.put(
    "/api/reconciliation-reviews",
    owner,
    sameOrigin,
    async (req, res) => {
      const { id, status, notes, previous } = req.body || {};
      if (
        !keys(id) ||
        !states.has(status) ||
        typeof notes !== "string" ||
        notes.length > 2000 ||
        !(previous === null || typeof previous === "string")
      )
        return res.sendStatus(400);
      const row = {
        issue_id: id,
        status,
        notes: notes.trim(),
        updated_at: new Date().toISOString(),
        updated_by: req.staff.name,
      };
      try {
        if (!db) {
          if ((localReviews.get(id)?.updated_at ?? null) !== previous)
            return res
              .status(409)
              .json({
                error: "Another review was saved. Reload before editing.",
              });
          localReviews.set(id, row);
          return res.json(row);
        }
        const table = db.from("fwb_reconciliation_reviews");
        const result = previous
          ? await table
              .update(row)
              .eq("issue_id", id)
              .eq("updated_at", previous)
              .select()
              .maybeSingle()
          : await table.insert(row).select().single();
        if (result.error?.code === "23505" || (!result.error && !result.data))
          return res
            .status(409)
            .json({
              error: "Another review was saved. Reload before editing.",
            });
        if (result.error) throw result.error;
        res.json(result.data);
      } catch {
        unavailable(res);
      }
    },
  );

  app.put("/api/directory-status", owner, sameOrigin, async (req, res) => {
    const { key, active } = req.body || {};
    if (!keys(key) || ![true, false, null].includes(active))
      return res.sendStatus(400);
    const row = {
      person_key: key,
      active,
      updated_at: new Date().toISOString(),
    };
    try {
      if (!db) localOverrides.set(key, row);
      else {
        const { error } = await db
          .from("fwb_directory_overrides")
          .upsert(row, { onConflict: "person_key" });
        if (error) throw error;
      }
      res.json(row);
    } catch {
      unavailable(res);
    }
  });
}

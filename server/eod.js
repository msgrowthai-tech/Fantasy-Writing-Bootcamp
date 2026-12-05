import {
  EOD_CUTOVER,
  EOD_FIELDS,
  EOD_CUTOFF_HOUR,
  reportingClock,
} from "../shared/eod-fields.js";
import { requireRole } from "./roles.js";

function validDay(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

function normalizeMetrics(values, role) {
  const fields = EOD_FIELDS[role];
  if (!fields || !values || typeof values !== "object") return null;
  const metrics = {};
  for (const key of Object.keys(fields)) {
    const value = values[key];
    if (!Number.isFinite(value) || value < 0 || value > 100_000_000)
      return null;
    const money = key === "cash" || key === "revenue";
    if (!money && !Number.isInteger(value)) return null;
    metrics[key] = money ? Math.round(value * 100) / 100 : value;
  }
  return metrics;
}

export function installEod(app, db, origin, clock = reportingClock) {
  const unavailable = (res) =>
    res
      .status(503)
      .json({ error: "Daily reporting is temporarily unavailable." });

  app.get("/api/eod/mine", requireRole("sales"), async (req, res) => {
    if (!db) return unavailable(res);
    try {
      const { data, error } = await db
        .from("fwb_eod_reports")
        .select("report_date,metrics,notes,updated_at,sales_role")
        .eq("user_id", req.staff.userId)
        .order("report_date", { ascending: false })
        .limit(90);
      if (error) throw error;
      res.json({
        reports: data,
        today: clock().today,
        cutover: EOD_CUTOVER,
      });
    } catch {
      unavailable(res);
    }
  });

  app.put("/api/eod/mine", requireRole("sales"), async (req, res) => {
    if (!db) return unavailable(res);
    if (req.get("origin") && req.get("origin") !== origin)
      return res.status(403).json({ error: "Request origin not allowed." });
    const { date, metrics, notes } = req.body || {};
    const values = normalizeMetrics(metrics, req.staff.salesRole);
    if (
      !validDay(date) ||
      date < EOD_CUTOVER ||
      date > clock().today ||
      !values ||
      typeof notes !== "string" ||
      notes.length > 2000
    ) {
      return res.status(400).json({
        error: "Enter all daily counts and choose an eligible report date.",
      });
    }
    try {
      const { error } = await db.from("fwb_eod_reports").upsert(
        {
          user_id: req.staff.userId,
          report_date: date,
          sales_role: req.staff.salesRole,
          rep_name: req.staff.name,
          metrics: values,
          notes: notes.trim(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,report_date" },
      );
      if (error) throw error;
      res.json({ ok: true, date });
    } catch {
      unavailable(res);
    }
  });

  app.get(
    "/api/eod/checklist",
    requireRole("owner", "manager"),
    async (req, res) => {
      if (!db) return unavailable(res);
      const { today, hour } = clock();
      const date = req.query.date || today;
      if (!validDay(date) || date > today)
        return res
          .status(400)
          .json({ error: "Choose a valid reporting date." });
      const weekday = new Date(date).getUTCDay();
      try {
        const [staff, reports] = await Promise.all([
          db
            .from("fwb_staff_profiles")
            .select("user_id,display_name,sales_role,required_weekdays")
            .eq("role", "sales")
            .eq("active", true)
            .order("display_name"),
          db
            .from("fwb_eod_reports")
            .select("user_id,metrics,notes,updated_at")
            .eq("report_date", date),
        ]);
        if (staff.error || reports.error) throw staff.error || reports.error;
        const byPerson = new Map(
          reports.data.map((report) => [report.user_id, report]),
        );
        const rows = staff.data.map((person) => {
          const report = byPerson.get(person.user_id);
          let status = "Due";
          if (report) status = "Submitted";
          else if (date < EOD_CUTOVER) status = "Before cutover";
          else if (!person.required_weekdays.includes(weekday))
            status = "Scheduled off";
          else if (date < today || hour >= EOD_CUTOFF_HOUR) status = "Missing";
          return {
            id: person.user_id,
            name: person.display_name,
            role: person.sales_role,
            status,
            metrics: report?.metrics,
            notes: report?.notes,
            updatedAt: report?.updated_at,
          };
        });
        res.json({ date, today, rows });
      } catch {
        unavailable(res);
      }
    },
  );
}

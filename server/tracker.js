const collections = [
  "students",
  "submissions",
  "breaks",
  "coaches",
  "houses",
  "modules",
];

export const emptyTracker = {
  students: [],
  submissions: [],
  breaks: [],
  coaches: ["Jed", "Peter", "Beth", "Steph", "Tabby"],
  houses: [
    "Ashfall",
    "Honeygrove",
    "Mistveil",
    "Silverleaf",
    "Starforge",
    "Sunspear",
    "Winterglass",
  ],
  modules: Array.from({ length: 12 }, (_, index) => ({
    name: `Module ${index + 1}`,
    instruction: "",
  })),
};

const isDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const interval = (row) =>
  row &&
  isDate(row.start) &&
  (!row.end || (isDate(row.end) && row.end >= row.start));
const string = (value, maximum = 300) =>
  typeof value === "string" && value.length <= maximum;
const names = (values) =>
  values.length <= 100 &&
  new Set(values).size === values.length &&
  values.every(
    (value) => string(value) && value.trim() === value && value.length,
  );
const distinct = (records) =>
  new Set(records.map((row) => row?.id)).size === records.length &&
  records.every((row) => row && string(row.id) && row.id.length);

function validState(state) {
  if (!state || !collections.every((key) => Array.isArray(state[key])))
    return false;
  const { students, submissions, breaks, coaches, houses, modules } = state;
  const studentIds = new Set(students.map((row) => row?.id));
  return (
    names(coaches) &&
    names(houses) &&
    modules.length === 12 &&
    modules.every(
      (entry) =>
        entry &&
        string(entry.name) &&
        entry.name.trim() &&
        string(entry.instruction, 5000),
    ) &&
    distinct(students) &&
    students.every(
      (row) =>
        string(row.name) &&
        row.name.trim() &&
        string(row.email) &&
        (!row.start || isDate(row.start)) &&
        (!row.coach || coaches.includes(row.coach)) &&
        (!row.house || houses.includes(row.house)) &&
        ["Active", "On Pause", "Finished", "Unspecified"].includes(
          row.status,
        ) &&
        Array.isArray(row.pauses) &&
        distinct(row.pauses) &&
        row.pauses.every(interval),
    ) &&
    distinct(breaks) &&
    breaks.every(
      (row) => interval(row) && row.end && string(row.name) && row.name.trim(),
    ) &&
    distinct(submissions) &&
    submissions.every(
      (row) =>
        studentIds.has(row.studentId) &&
        ((Number.isInteger(row.module) &&
          row.module >= 1 &&
          row.module <= modules.length) ||
          (row.sourceId && row.module === null)) &&
        string(row.submittedAt) &&
        (Number.isFinite(Date.parse(row.submittedAt)) ||
          (row.sourceId && !row.submittedAt)) &&
        (!row.reviewedAt ||
          (string(row.reviewedAt) &&
            Number.isFinite(Date.parse(row.reviewedAt)) &&
            (!row.submittedAt ||
              Date.parse(row.reviewedAt) >= Date.parse(row.submittedAt)))) &&
        (!row.feedbackStatus ||
          ["Pending", "Complete"].includes(row.feedbackStatus)) &&
        string(row.content, 20000) &&
        (row.content.trim() || row.sourceId) &&
        string(row.notes, 20000),
    )
  );
}

function coachState(state, coach) {
  const students = state.students.filter((student) => student.coach === coach);
  const ids = new Set(students.map((student) => student.id));
  return {
    ...state,
    coaches: [coach],
    students,
    submissions: state.submissions.filter((submission) =>
      ids.has(submission.studentId),
    ),
  };
}

export function installTracker(app, db, origin) {
  let local = { revision: 0, state: structuredClone(emptyTracker) };
  app.get("/api/tracker", async (req, res) => {
    try {
      if (!db) return res.json(local);
      const { data, error } = await db
        .from("fwb_tracker")
        .select("revision,state")
        .eq("id", true)
        .single();
      if (error) throw error;
      res.json(
        req.staff.role === "coach"
          ? {
              revision: data.revision,
              state: coachState(data.state, req.staff.coachKey),
            }
          : data,
      );
    } catch {
      res
        .status(503)
        .json({ error: "The tracker is temporarily unavailable." });
    }
  });
  app.patch("/api/tracker/review", async (req, res) => {
    if (req.staff.role !== "coach") return res.sendStatus(403);
    if (!db) return res.sendStatus(503);
    if (req.get("origin") && req.get("origin") !== origin)
      return res.sendStatus(403);
    const { id, notes, status, revision } = req.body || {};
    if (
      !string(id) ||
      !string(notes, 20000) ||
      !["Pending", "Complete"].includes(status) ||
      !Number.isSafeInteger(revision)
    ) {
      return res.status(400).json({ error: "Check the review fields." });
    }
    try {
      const current = await db
        .from("fwb_tracker")
        .select("revision,state")
        .eq("id", true)
        .single();
      if (current.error) throw current.error;
      const { state } = current.data;
      const visible = coachState(state, req.staff.coachKey);
      if (!visible.submissions.some((submission) => submission.id === id))
        return res.sendStatus(404);
      if (current.data.revision !== revision)
        return res
          .status(409)
          .json({ error: "The tracker changed. Reload before editing." });
      const submission = state.submissions.find((entry) => entry.id === id);
      const wasComplete =
        submission.feedbackStatus === "Complete" ||
        Boolean(submission.reviewedAt);
      submission.notes = notes;
      submission.feedbackStatus = status;
      submission.reviewedAt =
        status === "Pending"
          ? ""
          : submission.reviewedAt ||
            (wasComplete ? "" : new Date().toISOString());
      const next = { revision: revision + 1, state };
      const result = await db
        .from("fwb_tracker")
        .update(next)
        .eq("id", true)
        .eq("revision", revision)
        .select("revision")
        .maybeSingle();
      if (result.error) throw result.error;
      if (!result.data)
        return res
          .status(409)
          .json({ error: "The tracker changed. Reload before editing." });
      res.json({
        revision: next.revision,
        state: coachState(state, req.staff.coachKey),
      });
    } catch {
      res.status(503).json({ error: "The review could not be saved." });
    }
  });
  app.put("/api/tracker", async (req, res) => {
    if (req.staff.role !== "owner") return res.sendStatus(403);
    const { revision, state } = req.body ?? {};
    if (
      req.get("origin") &&
      req.get("origin") !== origin &&
      (db || req.get("sec-fetch-site") !== "same-origin")
    ) {
      return res.status(403).json({ error: "Request origin not allowed." });
    }
    if (!Number.isSafeInteger(revision) || !validState(state)) {
      return res
        .status(400)
        .json({ error: "Check the tracker fields and try again." });
    }
    const next = { revision: revision + 1, state };
    try {
      if (db) {
        const { data, error } = await db
          .from("fwb_tracker")
          .update(next)
          .eq("id", true)
          .eq("revision", revision)
          .select("revision")
          .maybeSingle();
        if (error) throw error;
        if (!data)
          return res
            .status(409)
            .json({ error: "The tracker changed. Reload before editing." });
      } else {
        if (revision !== local.revision)
          return res
            .status(409)
            .json({ error: "The tracker changed. Reload before editing." });
        local = next;
      }
      res.json(next);
    } catch {
      res.status(503).json({ error: "The tracker could not be saved." });
    }
  });
}

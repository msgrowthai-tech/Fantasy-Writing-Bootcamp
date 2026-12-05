import React, { useEffect, useState } from "react";
import { expectedModule } from "./tracker-progress.js";

const views = [
  "Review queue",
  "Students",
  "Submissions",
  "Breaks & pauses",
  "Dashboard",
  "Settings",
];
const statuses = ["Active", "On Pause", "Finished", "Unspecified"];
const today = () => new Date().toLocaleDateString("sv-SE");
const isComplete = (item) =>
  item.feedbackStatus
    ? item.feedbackStatus === "Complete"
    : Boolean(item.reviewedAt);
const byNewest = (a, b) => b.submittedAt.localeCompare(a.submittedAt);
const formatDate = (date) =>
  date
    ? new Date(
        date.length === 10 ? date + "T12:00:00" : date,
      ).toLocaleDateString()
    : "—";
const elapsed = (milliseconds) => {
  const hours = Math.max(0, Math.floor(milliseconds / 3_600_000));
  return hours >= 24
    ? `${Math.floor(hours / 24)}d ${hours % 24}h`
    : `${hours}h`;
};

function Select({ label, value, onChange, choices, empty, name, required }) {
  return (
    <label>
      {label}
      <select
        name={name}
        {...(onChange ? { value, onChange } : { defaultValue: value })}
        required={required}
      >
        {empty && <option value="">{empty}</option>}
        {choices.map((choice) => (
          <option key={choice}>{choice}</option>
        ))}
      </select>
    </label>
  );
}

function Grid({ headers, rows, empty }) {
  if (!rows.length) return <p className="trackerEmpty">{empty}</p>;
  return (
    <div className="trackerGrid">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, ...cells]) => (
            <tr key={key}>
              {cells.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CoachingTracker({
  coachOnly = false,
  initialView = "Review queue",
  initialQuery = "",
}) {
  const [snapshot, setSnapshot] = useState(null);
  const [view, setView] = useState(initialView);
  const [coach, setCoach] = useState("");
  const [status, setStatus] = useState("");
  const [module, setModule] = useState("");
  const [house, setHouse] = useState("");
  const [query, setQuery] = useState(initialQuery);
  const [editor, setEditor] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setMessage("");
    try {
      const response = await fetch("/api/tracker");
      if (!response.ok) throw new Error("The tracker could not load.");
      setSnapshot(await response.json());
    } catch (error) {
      setMessage(error.message);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function save(change, review) {
    setBusy(true);
    setMessage("");
    try {
      const next = structuredClone(snapshot.state);
      change(next);
      const response = await fetch(
        coachOnly ? "/api/tracker/review" : "/api/tracker",
        {
          method: coachOnly ? "PATCH" : "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            revision: snapshot.revision,
            ...(coachOnly ? review : { state: next }),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Changes could not be saved.");
      setSnapshot(result);
      setEditor(null);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!snapshot)
    return (
      <section className="panel tracker">
        {message ? (
          <>
            <p role="alert">{message}</p>
            <button onClick={load}>Retry</button>
          </>
        ) : (
          <p>Loading coaching tracker…</p>
        )}
      </section>
    );
  const { students, submissions, breaks, coaches, houses, modules } =
    snapshot.state;
  const studentById = new Map(students.map((student) => [student.id, student]));
  const matching = students.filter(
    (student) =>
      (!coach || (student.coach || "No coach") === coach) &&
      (!query ||
        `${student.name} ${student.email}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  );
  const roster = matching.filter(
    (student) =>
      (!status || student.status === status) &&
      (!house || student.house === house),
  );
  const matchingIds = new Set(matching.map((student) => student.id));
  const relevant = submissions.filter((submission) =>
    matchingIds.has(submission.studentId),
  );
  const pending = relevant
    .filter((submission) => !isComplete(submission))
    .sort(byNewest)
    .reverse();
  const reviewed = relevant.filter(isComplete);
  const timedReviews = reviewed.filter(
    (item) => item.submittedAt && item.reviewedAt,
  );
  const expected = (student) =>
    expectedModule(
      student.start,
      [...breaks, ...student.pauses],
      today(),
      modules.length,
    );
  const moduleName = (num) => modules[num - 1]?.name || "—";
  const open = (kind, record = {}) => {
    setEditor({ kind, record });
    setMessage("");
  };
  const go = (next) => {
    setView(next);
    setStatus("");
    setModule("");
    setHouse("");
    setEditor(null);
    setMessage("");
  };

  const submissionsGrid = (items, showWait) => (
    <Grid
      headers={[
        "Student",
        "Module",
        "Submitted",
        showWait ? "Waiting" : "Status",
        "Submission",
      ]}
      empty={
        showWait
          ? "No submissions are waiting for feedback."
          : "No submissions match these filters."
      }
      rows={items.map((item) => [
        item.id,
        studentById.get(item.studentId)?.name,
        moduleName(item.module),
        formatDate(item.submittedAt),
        showWait
          ? item.submittedAt
            ? elapsed(Date.now() - Date.parse(item.submittedAt))
            : "Unknown"
          : isComplete(item)
            ? "Complete"
            : "Pending",
        <button onClick={() => open("review", item)}>Open submission</button>,
      ])}
    />
  );

  function submitEditor(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const { kind, record } = editor;
    if (coachOnly && kind !== "review") return;
    save(
      (next) => {
        if (kind === "student") {
          const updated = {
            ...record,
            id: record.id || crypto.randomUUID(),
            ...values,
            name: values.name.trim(),
            email: values.email.trim(),
            pauses: record.pauses || [],
          };
          next.students = record.id
            ? next.students.map((student) =>
                student.id === record.id ? updated : student,
              )
            : [...next.students, updated];
        }
        if (kind === "pause" || kind === "break") {
          const range = {
            id: crypto.randomUUID(),
            ...values,
            name: values.name.trim(),
          };
          if (kind === "break") next.breaks.push(range);
          else
            next.students
              .find((student) => student.id === record.id)
              .pauses.push(range);
        }
        if (kind === "submission")
          next.submissions.push({
            id: crypto.randomUUID(),
            studentId: values.studentId,
            module: Number(values.module),
            content: values.content.trim(),
            notes: "",
            submittedAt: new Date().toISOString(),
            reviewedAt: "",
          });
        if (kind === "review") {
          const item = next.submissions.find(
            (submission) => submission.id === record.id,
          );
          item.notes = values.notes;
          item.feedbackStatus = values.status;
          item.reviewedAt =
            values.status === "Complete"
              ? item.reviewedAt ||
                (isComplete(record) ? "" : new Date().toISOString())
              : "";
        }
        if (kind === "module")
          next.modules[record.index] = {
            name: values.name.trim(),
            instruction: values.instruction,
          };
        if (kind === "coach" || kind === "house") {
          const list = kind === "coach" ? next.coaches : next.houses;
          const name = values.name.trim();
          if (list.includes(name)) throw new Error("This name already exists.");
          list.push(name);
        }
      },
      { id: record.id, notes: values.notes, status: values.status },
    );
  }

  const editorTitles = {
    student: "Student details",
    profile: "Student details",
    pause: "Add individual pause",
    break: "Add programme break",
    submission: "Record a submission",
    review: "Review submission",
    module: "Edit module",
    coach: "Add coach",
    house: "Add house",
  };
  const record = editor?.record;
  return (
    <section className="panel tracker" aria-label="Coaching tracker">
      <nav className="trackerTabs" aria-label="Tracker sections">
        {views
          .filter(
            (name) =>
              !coachOnly ||
              ["Review queue", "Students", "Submissions"].includes(name),
          )
          .map((name) => (
            <button
              key={name}
              aria-current={name === view ? "page" : undefined}
              onClick={() => go(name)}
            >
              {name}
              {name === "Review queue" && pending.length > 0
                ? ` (${pending.length})`
                : ""}
            </button>
          ))}
      </nav>

      <div className="trackerFilters">
        {view !== "Settings" && (
          <Select
            label="Coach"
            value={coach}
            onChange={(e) => setCoach(e.target.value)}
            choices={[...coaches, "No coach"]}
            empty="All coaches"
          />
        )}
        {["Students", "Submissions", "Review queue"].includes(view) && (
          <label>
            Search students
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name or email"
            />
          </label>
        )}
        {["Students", "Submissions"].includes(view) && (
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            choices={view === "Students" ? statuses : ["Pending", "Complete"]}
            empty="Any status"
          />
        )}
        {view === "Students" && (
          <Select
            label="House"
            value={house}
            onChange={(e) => setHouse(e.target.value)}
            choices={houses}
            empty="Any house"
          />
        )}
        {view === "Submissions" && (
          <label>
            Module
            <select value={module} onChange={(e) => setModule(e.target.value)}>
              <option value="">Any module</option>
              {modules.map((item, index) => (
                <option key={index} value={index + 1}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="trackerActions">
          {view === "Students" && !coachOnly && (
            <button onClick={() => open("student")}>Add student</button>
          )}
          {view === "Submissions" && !coachOnly && (
            <button
              disabled={!students.length}
              onClick={() => open("submission")}
            >
              Record submission
            </button>
          )}
          {view === "Breaks & pauses" && (
            <button onClick={() => open("break")}>Add programme break</button>
          )}
        </div>
      </div>
      {message && (
        <div role="alert" className="trackerAlert">
          {message} <button onClick={load}>Reload tracker</button>
        </div>
      )}

      {students.length === 0 && (
        <p className="trackerEmpty">
          This workspace has no imported tracker history. Add a student to start
          tracking new submissions.
        </p>
      )}
      {view === "Review queue" && (
        <>
          <h3>Waiting for feedback</h3>
          {pending.length
            ? [
                ...new Set(
                  pending.map(
                    (item) =>
                      studentById.get(item.studentId)?.coach || "No coach",
                  ),
                ),
              ].map((name) => (
                <section key={name}>
                  <h4>{name}</h4>
                  {submissionsGrid(
                    pending.filter(
                      (item) =>
                        (studentById.get(item.studentId)?.coach ||
                          "No coach") === name,
                    ),
                    true,
                  )}
                </section>
              ))
            : submissionsGrid([], true)}
        </>
      )}
      {view === "Submissions" && (
        <>
          <h3>Student submissions</h3>
          {submissionsGrid(
            relevant
              .filter(
                (item) =>
                  (!module || item.module === Number(module)) &&
                  (!status ||
                    status === (isComplete(item) ? "Complete" : "Pending")),
              )
              .sort(byNewest),
            false,
          )}
        </>
      )}
      {view === "Students" && (
        <>
          <h3>Student progress</h3>
          <Grid
            headers={[
              "Student",
              "Coach",
              "House",
              "Status",
              "Start",
              "Expected",
              "Modules",
              "Last submission",
              "Pauses",
            ]}
            empty="No students match these filters."
            rows={roster.map((student) => {
              const items = relevant
                .filter((item) => item.studentId === student.id)
                .sort(byNewest);
              return [
                student.id,
                <button
                  onClick={() =>
                    open(coachOnly ? "profile" : "student", student)
                  }
                >
                  {student.name}
                </button>,
                student.coach || "—",
                student.house || "—",
                student.status,
                formatDate(student.start),
                moduleName(expected(student)),
                <div className="trackerProgress">
                  {modules.map((item, i) => {
                    const latest =
                      items.find(
                        (submission) =>
                          submission.module === i + 1 &&
                          !isComplete(submission),
                      ) ||
                      items.find((submission) => submission.module === i + 1);
                    const stage = latest
                      ? isComplete(latest)
                        ? "Complete"
                        : "Pending"
                      : "No submission";
                    return (
                      <button
                        key={i}
                        className={stage.toLowerCase().replaceAll(" ", "-")}
                        disabled={!latest}
                        aria-label={`${item.name}: ${stage}`}
                        title={`${item.name}: ${stage}`}
                        onClick={() => open("review", latest)}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>,
                formatDate(
                  items[0]?.submittedAt || student.airtable?.lastSubmission,
                ),
                coachOnly ? (
                  "—"
                ) : (
                  <button onClick={() => open("pause", student)}>
                    Add pause
                  </button>
                ),
              ];
            })}
          />
        </>
      )}
      {view === "Breaks & pauses" && (
        <>
          <h3>Programme breaks</h3>
          <Grid
            headers={["Name", "Start", "End"]}
            empty="No programme breaks recorded."
            rows={breaks.map((item) => [
              item.id,
              item.name,
              formatDate(item.start),
              formatDate(item.end),
            ])}
          />
          <h3>Individual pauses</h3>
          <Grid
            headers={["Student", "Coach", "Reason", "Start", "End"]}
            empty="No individual pauses recorded."
            rows={matching.flatMap((student) =>
              student.pauses.map((pause) => [
                pause.id,
                student.name,
                student.coach || "—",
                pause.name || "—",
                formatDate(pause.start),
                pause.end ? formatDate(pause.end) : "Ongoing",
              ]),
            )}
          />
        </>
      )}
      {view === "Dashboard" && (
        <>
          <h3>Coaching overview</h3>
          <dl className="trackerStats">
            {[
              [
                "Active students",
                matching.filter((student) => student.status === "Active")
                  .length,
              ],
              [
                "On pause",
                matching.filter((student) => student.status === "On Pause")
                  .length,
              ],
              ["Waiting for feedback", pending.length],
              [
                "Average feedback time",
                timedReviews.length
                  ? elapsed(
                      timedReviews.reduce(
                        (sum, item) =>
                          sum +
                          Date.parse(item.reviewedAt) -
                          Date.parse(item.submittedAt),
                        0,
                      ) / timedReviews.length,
                    )
                  : "—",
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <Grid
            headers={["Module", "Expected (active)", "Pending", "Complete"]}
            empty="No modules."
            rows={modules.map((item, i) => [
              i,
              item.name,
              matching.filter(
                (student) =>
                  student.status === "Active" && expected(student) === i + 1,
              ).length,
              pending.filter((submission) => submission.module === i + 1)
                .length,
              reviewed.filter((submission) => submission.module === i + 1)
                .length,
            ])}
          />
        </>
      )}
      {view === "Settings" && (
        <>
          <h3>Programme settings</h3>
          <div className="trackerSettings">
            <div>
              <h4>Coaches</h4>
              <p>{coaches.join(", ")}</p>
              <button onClick={() => open("coach")}>Add coach</button>
            </div>
            <div>
              <h4>Houses</h4>
              <p>{houses.join(", ")}</p>
              <button onClick={() => open("house")}>Add house</button>
            </div>
          </div>
          <Grid
            headers={["Module", "Student instructions", ""]}
            empty="No modules."
            rows={modules.map((item, index) => [
              index,
              item.name,
              item.instruction || "No instructions",
              <button onClick={() => open("module", { ...item, index })}>
                Edit
              </button>,
            ])}
          />
        </>
      )}

      {editor && (
        <div className="trackerOverlay">
          <section
            className="panel trackerDialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tracker-editor-title"
          >
            <h3 id="tracker-editor-title">{editorTitles[editor.kind]}</h3>
            {message && <p role="alert">{message}</p>}
            <form onSubmit={submitEditor} key={editor.kind + (record.id || "")}>
              {[
                "student",
                "pause",
                "break",
                "module",
                "coach",
                "house",
              ].includes(editor.kind) && (
                <label>
                  {editor.kind === "pause" ? "Reason" : "Name"}
                  <input
                    name="name"
                    defaultValue={editor.kind === "pause" ? "" : record.name}
                    maxLength={300}
                    required={editor.kind !== "pause"}
                  />
                </label>
              )}
              {editor.kind === "student" && (
                <>
                  <label>
                    Email
                    <input
                      type="email"
                      name="email"
                      defaultValue={record.email}
                      maxLength={300}
                    />
                  </label>
                  <Select
                    label="Assigned coach"
                    name="coach"
                    value={record.coach || ""}
                    choices={coaches}
                    empty="No coach"
                  />
                  <Select
                    label="House"
                    name="house"
                    value={record.house || ""}
                    choices={houses}
                    empty="No house"
                  />
                  <Select
                    label="Status"
                    name="status"
                    value={record.status || "Active"}
                    choices={statuses}
                    required
                  />
                </>
              )}
              {["student", "profile"].includes(editor.kind) &&
                record.airtable && (
                  <section aria-label="Imported Airtable history">
                    <h4>Airtable history</h4>
                    <p>
                      {record.airtable.submissionIds.length} linked submissions
                      ·{" "}
                      {record.airtable.feedbackIndicator ||
                        "No feedback summary"}
                    </p>
                    {record.airtable.moduleProgress && (
                      <p>{record.airtable.moduleProgress}</p>
                    )}
                    {record.airtable.notes && (
                      <p className="trackerSubmission">
                        {record.airtable.notes}
                      </p>
                    )}
                    {/^https?:\/\//i.test(record.airtable.notion) && (
                      <a
                        href={record.airtable.notion}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open Notion workbook
                      </a>
                    )}
                  </section>
                )}
              {["student", "pause", "break"].includes(editor.kind) && (
                <label>
                  Start date
                  <input
                    type="date"
                    name="start"
                    defaultValue={editor.kind === "student" ? record.start : ""}
                    required={editor.kind !== "student"}
                  />
                </label>
              )}
              {["pause", "break"].includes(editor.kind) && (
                <label>
                  End date
                  <input
                    type="date"
                    name="end"
                    required={editor.kind === "break"}
                  />
                </label>
              )}
              {editor.kind === "submission" && (
                <>
                  <label>
                    Student
                    <select name="studentId" required defaultValue="">
                      <option value="">Choose a student</option>
                      {students.map((student) => (
                        <option key={student.id} value={student.id}>
                          {student.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Module
                    <select
                      name="module"
                      defaultValue="1"
                      onChange={(e) =>
                        setEditor({
                          ...editor,
                          record: { module: Number(e.target.value) },
                        })
                      }
                    >
                      {modules.map((item, index) => (
                        <option key={index} value={index + 1}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {modules[(record.module || 1) - 1].instruction && (
                    <p>{modules[(record.module || 1) - 1].instruction}</p>
                  )}
                  <label>
                    Submission link or text
                    <textarea name="content" required maxLength={20000} />
                  </label>
                </>
              )}
              {editor.kind === "review" && (
                <>
                  <p>
                    {studentById.get(record.studentId)?.name} ·{" "}
                    {moduleName(record.module)} ·{" "}
                    {formatDate(record.submittedAt)}
                  </p>
                  {/^https?:\/\/\S+$/.test(record.content) ? (
                    <a href={record.content} target="_blank" rel="noreferrer">
                      Open submitted work
                    </a>
                  ) : (
                    <p className="trackerSubmission">
                      {record.content || "No submission content in the export."}
                    </p>
                  )}
                  <label>
                    Coach notes
                    <textarea
                      name="notes"
                      defaultValue={record.notes}
                      maxLength={20000}
                    />
                  </label>
                  <Select
                    label="Feedback status"
                    name="status"
                    value={isComplete(record) ? "Complete" : "Pending"}
                    choices={["Pending", "Complete"]}
                    required
                  />
                </>
              )}
              {editor.kind === "module" && (
                <label>
                  Student instructions
                  <textarea
                    name="instruction"
                    defaultValue={record.instruction}
                    maxLength={5000}
                  />
                </label>
              )}
              {editor.kind === "profile" && (
                <p>
                  {record.name} · {record.status} · {record.house || "No house"}
                </p>
              )}
              <footer>
                <button
                  type="button"
                  onClick={() => setEditor(null)}
                  disabled={busy}
                >
                  Cancel
                </button>
                {editor.kind !== "profile" && (
                  <button disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                )}
              </footer>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

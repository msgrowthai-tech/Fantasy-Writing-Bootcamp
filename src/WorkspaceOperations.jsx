import React, { useEffect, useState } from "react";

const REVIEW_LABELS = {
  open: "Unresolved",
  in_review: "In review",
  resolved: "Resolved",
};
const sections = [
  "Reconciliation",
  "Students",
  "Coaching roster",
  "Student pods",
  "Team directory",
  "Workbook settings",
  "Sources",
];
const display = (value) =>
  value === null || value === undefined || value === "" ? "—" : String(value);
const normalized = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

function roleOf(value) {
  const role = normalized(value);
  if (role.includes("coach")) return "Coach";
  if (/admissions? officer|closer/.test(role)) return "Closer";
  if (/enrollment specialist|setter/.test(role)) return "Setter";
  return value || "Other";
}

function linkedIdentity(value) {
  const name = normalized(value);
  return (
    {
      "tate bavidge": "tate",
      "william forward": "william",
      "michael grossman": "michael",
      "waleed arrar": "waleed",
      "manoj somasundaram": "manoj",
    }[name] || name
  );
}

function Rows({ headings, entries, empty = "No records match this view." }) {
  if (!entries.length) return <p className="trackerEmpty">{empty}</p>;
  return (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map(([id, ...cells]) => (
            <tr key={id}>
              {cells.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecordDialog({ title, description, onClose, children }) {
  useEffect(() => {
    const listener = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [onClose]);
  return (
    <div className="modalBackdrop" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ops-record-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="panelHeader">
          <div>
            <h2 id="ops-record-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button
            type="button"
            className="iconButton"
            aria-label="Close details"
            onClick={onClose}
            autoFocus
          >
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function Fields({ entries }) {
  return (
    <dl>
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{display(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      body.error || "The workspace request could not be completed.",
    );
  }
  return response.json();
}

function update(path, payload) {
  return api(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function directory(ops) {
  const people = new Map();
  for (const record of ops.sheets.Team || []) {
    const grouping = roleOf(record.Role);
    const id = `${grouping.toLowerCase()}:${linkedIdentity(record.Name)}`;
    if (!record.Name) continue;
    people.set(id, {
      id,
      name: record.Name,
      role: grouping,
      sourceStatus: record.Active,
      workbook: record,
      account: null,
    });
  }
  for (const profile of ops.profiles) {
    const grouping =
      profile.role === "coach"
        ? "Coach"
        : { closer: "Closer", setter: "Setter" }[profile.sales_role] ||
          profile.role;
    const id = `${grouping.toLowerCase()}:${linkedIdentity(profile.coach_key || profile.display_name)}`;
    people.set(id, {
      ...people.get(id),
      id,
      name: profile.display_name,
      role: grouping,
      account: profile.active ? "Enabled" : "Disabled",
    });
  }
  for (const coach of ops.tracker.coaches) {
    const id = `coach:${linkedIdentity(coach)}`;
    if (!people.has(id)) people.set(id, { id, name: coach, role: "Coach" });
  }
  const overrides = new Map(
    ops.overrides.map((row) => [row.person_key, row.active]),
  );
  return [...people.values()]
    .map((person) => {
      const override = overrides.get(person.id);
      return {
        ...person,
        override,
        status:
          override == null
            ? person.sourceStatus || "Unspecified"
            : override
              ? "Active"
              : "Inactive",
      };
    })
    .sort(
      (a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name),
    );
}

export default function WorkspaceOperations({
  data,
  reviews,
  onReview,
  refreshDashboard,
  openCoachingTracker,
}) {
  const [section, setSection] = useState("Reconciliation");
  const [ops, setOps] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [detail, setDetail] = useState(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    try {
      setOps(await api("/api/operations"));
      setError("");
    } catch (cause) {
      setError(cause.message);
    }
  }
  useEffect(() => {
    refresh();
    const poll = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 60_000);
    return () => window.clearInterval(poll);
  }, []);
  const choose = (name) => {
    setSection(name);
    setSearch("");
    setFilter("");
    setDetail(null);
    setNotice("");
  };
  const matches = (...values) =>
    values.some((value) => normalized(value).includes(normalized(search)));
  const reviewMap = new Map(reviews.map((review) => [review.issue_id, review]));
  const issues = data.issues.map((issue) => ({
    ...issue,
    review: reviewMap.get(issue.id),
  }));
  const bank = ops?.sheets?.Reconciliation || [];
  const roster = ops?.sheets?.["Coaching Roster"] || [];
  const workbookStudents = ops?.sheets?.Students || [];
  const trackedStudents = ops?.tracker?.students || [];
  const trackedByEmail = new Map(
    trackedStudents
      .filter((student) => normalized(student.email))
      .map((student) => [normalized(student.email), student]),
  );
  const byRosterEmail = new Map(
    roster
      .filter((row) => normalized(row.Email))
      .map((row) => [normalized(row.Email), row]),
  );
  const students = workbookStudents.map((record) => ({
    id: normalized(record["Email (unique)"]),
    record,
    tracker: trackedByEmail.get(normalized(record["Email (unique)"])),
  }));
  const workbookEmails = new Set(students.map((student) => student.id));
  for (const record of trackedStudents) {
    if (
      !normalized(record.email) ||
      !workbookEmails.has(normalized(record.email))
    )
      students.push({ id: record.id, tracker: record });
  }
  const people = ops ? directory(ops) : [];
  const filteredPeople = people.filter(
    (person) =>
      matches(person.name, person.role) &&
      (!filter || person.status === filter),
  );
  const podGroups = ops
    ? [
        ...new Set([
          ...ops.tracker.houses,
          ...trackedStudents.map((s) => s.house).filter(Boolean),
        ]),
      ]
    : [];
  const close = () => {
    if (!saving) setDetail(null);
  };

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const values = new FormData(event.currentTarget);
      if (detail.kind === "review") {
        const review = await update("/api/reconciliation-reviews", {
          id: detail.issue.id,
          status: values.get("status"),
          notes: values.get("notes"),
          previous: detail.issue.review?.updated_at ?? null,
        });
        onReview(review);
        setNotice(
          `Review saved as ${REVIEW_LABELS[review.status].toLowerCase()}.`,
        );
      } else {
        const active = values.get("active");
        const row = await update("/api/directory-status", {
          key: detail.person.id,
          active: active === "" ? null : active === "true",
        });
        setOps((current) => ({
          ...current,
          overrides: [
            ...current.overrides.filter(
              (item) => item.person_key !== row.person_key,
            ),
            row,
          ],
        }));
        setNotice("Directory status saved.");
      }
      setDetail(null);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel tracker operations">
      <nav aria-label="Data and operations sections">
        {sections.map((name) => (
          <button
            key={name}
            aria-current={section === name ? "page" : undefined}
            onClick={() => choose(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      <div className="trackerFilters">
        <label>
          Search {section.toLowerCase()}
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            type="search"
          />
        </label>
        {["Reconciliation", "Team directory"].includes(section) && (
          <label>
            Status
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="">All statuses</option>
              {(section === "Reconciliation"
                ? Object.entries(REVIEW_LABELS)
                : ["Active", "Inactive", "Unspecified"].map((value) => [
                    value,
                    value,
                  ])
              ).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="trackerActions">
          <button
            onClick={() => {
              refresh();
              refreshDashboard();
            }}
          >
            Refresh data
          </button>
        </div>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && !detail && (
        <p role="alert" className="trackerAlert">
          {error}
        </p>
      )}
      {section === "Reconciliation" && (
        <>
          <h3>Reconciliation queue</h3>
          <p>
            {
              issues.filter((issue) => issue.review?.status !== "resolved")
                .length
            }{" "}
            unresolved or in review
          </p>
          <Rows
            headings={["Issue", "Source", "Status"]}
            entries={issues
              .filter(
                (issue) =>
                  matches(issue.title, issue.detail, issue.source) &&
                  (!filter || (issue.review?.status || "open") === filter),
              )
              .map((issue) => [
                issue.id,
                <>
                  <button
                    className="issueLink"
                    onClick={() => {
                      setError("");
                      setDetail({ kind: "review", issue });
                    }}
                  >
                    {issue.title}
                  </button>
                  <p>{issue.detail}</p>
                </>,
                issue.source,
                REVIEW_LABELS[issue.review?.status || "open"],
              ])}
          />
          {bank.length > 0 && (
            <>
              <h3>Workbook reconciliation checks</h3>
              <Rows
                headings={["Check", "Value", "Workbook notes"]}
                entries={bank
                  .filter((r) => matches(r.METRIC, r.NOTES))
                  .map((r) => [
                    r.METRIC,
                    r.METRIC,
                    display(r.VALUE),
                    display(r.NOTES),
                  ])}
              />
            </>
          )}
        </>
      )}
      {section !== "Reconciliation" && !ops && !error && (
        <p role="status">Loading directory and workbook data…</p>
      )}
      {ops && section === "Students" && (
        <>
          <h3>Student directory</h3>
          <p>
            Workbook enrollment and payment fields are paired with coaching
            assignments by email.
          </p>
          <Rows
            headings={[
              "Student",
              "Offer",
              "Payment status",
              "Coach",
              "Pod",
              "Coaching status",
              "Details",
            ]}
            entries={students
              .filter(({ record, tracker }) =>
                matches(
                  record?.Student,
                  tracker?.name,
                  record?.["Email (unique)"],
                  tracker?.email,
                ),
              )
              .map((entry) => {
                const { id, record, tracker } = entry;
                return [
                  id,
                  record?.Student || tracker?.name,
                  display(record?.Offer),
                  display(record?.["Payment status"]),
                  display(tracker?.coach || record?.Coach),
                  display(tracker?.house),
                  display(
                    tracker?.status && tracker.status !== "Unspecified"
                      ? tracker.status
                      : record?.Status || tracker?.status,
                  ),
                  <button onClick={() => setDetail({ kind: "student", entry })}>
                    View
                  </button>,
                ];
              })}
          />
        </>
      )}
      {ops && section === "Coaching roster" && (
        <>
          <h3>Coaching compensation roster</h3>
          <p>
            These are the workbook assignments and payroll rules. Student
            coaching and pod updates are managed in the tracker.
          </p>
          <Rows
            headings={[
              "Student",
              "Coach",
              "Program",
              "Start date",
              "Verified payment",
              "Pod",
              "Details",
            ]}
            entries={roster
              .filter((row) => matches(row.Student, row.Coach, row.Email))
              .map((row) => [
                row._sourceRow || row.Email,
                row.Student,
                display(row.Coach),
                display(row.Program),
                display(row["Start date"]?.slice?.(0, 10)),
                display(row["Payment verified?"]),
                display(trackedByEmail.get(normalized(row.Email))?.house),
                <button onClick={() => setDetail({ kind: "roster", row })}>
                  View
                </button>,
              ])}
          />
        </>
      )}
      {ops && section === "Student pods" && (
        <>
          <h3>Student pods</h3>
          <p>Membership reflects the current coaching tracker.</p>
          <Rows
            headings={["Pod", "Students", "Coaches", "Details"]}
            entries={[...podGroups, "Unassigned"]
              .filter((name) => matches(name))
              .map((name) => {
                const members = trackedStudents.filter(
                  (student) => (student.house || "Unassigned") === name,
                );
                return [
                  name,
                  name,
                  members.length,
                  [
                    ...new Set(
                      members.map((student) => student.coach).filter(Boolean),
                    ),
                  ].join(", ") || "—",
                  <button
                    onClick={() => setDetail({ kind: "pod", name, members })}
                  >
                    View members
                  </button>,
                ];
              })}
          />
          <p>
            <button onClick={() => openCoachingTracker("Students")}>
              Manage assignments in Coaching tracker
            </button>
          </p>
        </>
      )}
      {ops && section === "Team directory" && (
        <>
          <h3>Coaches and sales reps</h3>
          <p>
            Workbook status updates with the source sync. Directory overrides
            affect this directory. Account access is displayed separately.
          </p>
          <Rows
            headings={[
              "Name",
              "Role",
              "Directory status",
              "Workbook status",
              "App access",
              "Action",
            ]}
            entries={filteredPeople.map((person) => [
              person.id,
              person.name,
              person.role,
              person.status,
              display(person.sourceStatus),
              person.account || "Unassigned",
              <button
                onClick={() => {
                  setError("");
                  setDetail({ kind: "person", person });
                }}
              >
                Edit status
              </button>,
            ])}
          />
        </>
      )}
      {ops && section === "Workbook settings" && (
        <>
          <h3>Workbook settings</h3>
          <p>
            Current source values for fees, commissions, compensation, and
            planning. Updates come from Google Sheets.
          </p>
          <Rows
            headings={["Setting", "Value", "Workbook notes"]}
            entries={(ops.sheets.Settings || [])
              .filter((row) => row.SETTING && matches(row.SETTING, row.NOTES))
              .map((row) => [
                row.SETTING,
                row.SETTING,
                typeof row.VALUE === "number" &&
                /rate|profit split/i.test(row.SETTING)
                  ? new Intl.NumberFormat("en-US", {
                      style: "percent",
                      maximumFractionDigits: 2,
                    }).format(row.VALUE)
                  : display(row.VALUE),
                display(row.NOTES),
              ])}
          />
        </>
      )}
      {ops && section === "Sources" && (
        <>
          <h3>Data sources</h3>
          <Fields
            entries={[
              [
                "Database",
                data.storage === "supabase"
                  ? "Connected to Supabase"
                  : "Local preview",
              ],
              [
                "Operations workbook sync",
                ops.syncedAt
                  ? new Date(ops.syncedAt).toLocaleString()
                  : `Imported snapshot · ${ops.sourceAsOf}`,
              ],
              ["Financial reporting snapshot", data.asOf],
              ["New Commas payments in reporting", data.livePayments ?? 0],
            ]}
          />
          <Rows
            headings={["Worksheet", "Rows in financial snapshot"]}
            entries={data.inventory
              .filter((row) => matches(row.name))
              .map((row) => [row.name, row.name, row.rows])}
          />
        </>
      )}

      {detail?.kind === "review" && (
        <RecordDialog
          title={detail.issue.title}
          description={detail.issue.detail}
          onClose={close}
        >
          <Fields
            entries={[
              ["Source", detail.issue.source],
              [
                "Last reviewed",
                detail.issue.review?.updated_at
                  ? new Date(detail.issue.review.updated_at).toLocaleString()
                  : "—",
              ],
              ["Reviewed by", detail.issue.review?.updated_by],
            ]}
          />
          {detail.issue.id === "bank-balance" && (
            <Fields
              entries={bank
                .filter((row) => /bank balance/i.test(row.METRIC))
                .map((row) => [row.METRIC, row.VALUE])}
            />
          )}
          {error && (
            <p role="alert" className="trackerAlert">
              {error}
            </p>
          )}
          <form onSubmit={save}>
            <label>
              Review status
              <select
                name="status"
                defaultValue={detail.issue.review?.status || "open"}
              >
                {Object.entries(REVIEW_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Review notes
              <textarea
                name="notes"
                defaultValue={detail.issue.review?.notes || ""}
                maxLength={2000}
              />
            </label>
            <footer>
              <button type="button" disabled={saving} onClick={close}>
                Cancel
              </button>
              <button disabled={saving}>
                {saving ? "Saving…" : "Save review"}
              </button>
            </footer>
          </form>
        </RecordDialog>
      )}
      {detail?.kind === "person" && (
        <RecordDialog
          title={detail.person.name}
          description={detail.person.role}
          onClose={close}
        >
          <Fields
            entries={[
              ["Workbook status", detail.person.sourceStatus],
              ["App account access", detail.person.account || "Unassigned"],
            ]}
          />
          {error && (
            <p role="alert" className="trackerAlert">
              {error}
            </p>
          )}
          <form onSubmit={save}>
            <label>
              Directory status
              <select
                name="active"
                defaultValue={
                  detail.person.override == null
                    ? ""
                    : String(detail.person.override)
                }
              >
                <option value="">Follow workbook</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </label>
            <footer>
              <button type="button" disabled={saving} onClick={close}>
                Cancel
              </button>
              <button disabled={saving}>
                {saving ? "Saving…" : "Save status"}
              </button>
            </footer>
          </form>
        </RecordDialog>
      )}
      {detail?.kind === "student" && (
        <RecordDialog
          title={detail.entry.record?.Student || detail.entry.tracker?.name}
          onClose={close}
        >
          <Fields
            entries={[
              [
                "Email",
                detail.entry.tracker?.email ||
                  detail.entry.record?.["Email (unique)"],
              ],
              ["Payment status", detail.entry.record?.["Payment status"]],
              [
                "Coach",
                detail.entry.tracker?.coach || detail.entry.record?.Coach,
              ],
              ["Pod", detail.entry.tracker?.house],
              [
                "Workbook compensation start",
                byRosterEmail
                  .get(detail.entry.id)
                  ?.["Start date"]?.slice?.(0, 10),
              ],
              ["Tracker start", detail.entry.tracker?.start],
              ["Coaching status", detail.entry.tracker?.status],
            ]}
          />
          {detail.entry.tracker && (
            <button
              onClick={() =>
                openCoachingTracker("Students", detail.entry.tracker.name)
              }
            >
              Open in Coaching tracker
            </button>
          )}
        </RecordDialog>
      )}
      {detail?.kind === "roster" && (
        <RecordDialog title={detail.row.Student} onClose={close}>
          <Fields
            entries={Object.entries(detail.row).filter(
              ([key]) => !key.startsWith("_"),
            )}
          />
        </RecordDialog>
      )}
      {detail?.kind === "pod" && (
        <RecordDialog title={detail.name} onClose={close}>
          <Rows
            headings={["Student", "Coach", "Status", ""]}
            entries={detail.members.map((student) => [
              student.id,
              student.name,
              display(student.coach),
              student.status,
              <button
                onClick={() => openCoachingTracker("Students", student.name)}
              >
                Open in tracker
              </button>,
            ])}
          />
        </RecordDialog>
      )}
    </section>
  );
}

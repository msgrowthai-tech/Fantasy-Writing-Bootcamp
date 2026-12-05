import React, { useEffect, useState } from "react";
import CoachingTracker from "./CoachingTracker.jsx";
import SalesReporting from "./SalesReporting.jsx";
import {
  EOD_FIELDS,
  EOD_CUTOVER,
  EOD_CUTOFF_HOUR,
  reportingClock,
} from "../shared/eod-fields.js";

async function request(path, options) {
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok)
    throw new Error(body.error || "The request could not be completed.");
  return body;
}

const dateLabel = (date) => new Date(date + "T12:00:00").toLocaleDateString();

function SalesRep({ role }) {
  const fields = EOD_FIELDS[role];
  const [snapshot, setSnapshot] = useState(null);
  const [date, setDate] = useState(reportingClock().today);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  async function load() {
    try {
      const next = await request("/api/eod/mine");
      setSnapshot(next);
    } catch (cause) {
      setError(cause.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  const prior = snapshot?.reports.find((report) => report.report_date === date);
  async function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setError("");
    setConfirmation("");
    setSaving(true);
    try {
      await request("/api/eod/mine", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          notes: values.get("notes"),
          metrics: Object.fromEntries(
            Object.keys(fields).map((key) => [key, Number(values.get(key))]),
          ),
        }),
      });
      setConfirmation(`Report saved for ${dateLabel(date)}.`);
      await load();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel tracker">
      <h2>
        {role === "closer"
          ? "Admission Officer EOD"
          : "Enrollment Specialist EOD"}
      </h2>
      {error && (
        <p role="alert" className="trackerAlert">
          {error}
        </p>
      )}
      {confirmation && <p role="status">{confirmation}</p>}
      {snapshot && (
        <>
          <div className="trackerFilters">
            <label>
              Reporting date
              <input
                type="date"
                min={snapshot.cutover}
                max={snapshot.today}
                value={date}
                onChange={(event) => {
                  setDate(event.currentTarget.value);
                  setConfirmation("");
                  setError("");
                }}
              />
            </label>
          </div>
          {date && date >= snapshot.cutover && date <= snapshot.today ? (
            <>
              <p>Enter 0 for any activity that didn’t happen.</p>
              <form key={date + (prior?.updated_at || "")} onSubmit={submit}>
                <div className="eodFields">
                  {Object.entries(fields).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        name={key}
                        min="0"
                        max="100000000"
                        step={["cash", "revenue"].includes(key) ? "0.01" : "1"}
                        required
                        defaultValue={prior?.metrics[key] ?? ""}
                      />
                    </label>
                  ))}
                </div>
                <label>
                  What went well, and where do you need feedback or help?
                  <textarea
                    name="notes"
                    maxLength={2000}
                    defaultValue={prior?.notes || ""}
                  />
                </label>
                <div className="trackerActions">
                  <button disabled={saving}>
                    {saving
                      ? "Saving…"
                      : prior
                        ? "Save correction"
                        : "Submit EOD report"}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <p>Website submissions begin {dateLabel(EOD_CUTOVER)}.</p>
          )}
          <h3>Your submitted reports</h3>
          {snapshot.reports.length ? (
            <div className="trackerGrid">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Deals closed</th>
                    <th>Cash collected</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.reports.map((report) => (
                    <tr key={report.report_date}>
                      <td>{dateLabel(report.report_date)}</td>
                      <td>{report.metrics.closes}</td>
                      <td>
                        {new Intl.NumberFormat("en-US", {
                          style: "currency",
                          currency: "USD",
                        }).format(report.metrics.cash)}
                      </td>
                      <td>
                        <button
                          onClick={() => {
                            setDate(report.report_date);
                            setConfirmation("");
                          }}
                        >
                          Open report
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No website reports submitted yet.</p>
          )}
        </>
      )}
    </section>
  );
}

export function EodChecklist() {
  const [date, setDate] = useState(reportingClock().today);
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    setError("");
    setSnapshot(null);
    request(`/api/eod/checklist?date=${encodeURIComponent(date)}`, {
      signal: controller.signal,
    })
      .then(setSnapshot)
      .catch((cause) => {
        if (cause.name !== "AbortError") setError(cause.message);
      });
    return () => controller.abort();
  }, [date]);
  return (
    <section className="panel tracker">
      <h2>Daily reporting checklist</h2>
      <p>
        Scheduled reps are due at {EOD_CUTOFF_HOUR - 12} p.m. Eastern. A
        zero-activity report counts as submitted.
      </p>
      <form
        className="trackerFilters"
        onSubmit={(event) => {
          event.preventDefault();
          const selected = new FormData(event.currentTarget).get("date");
          if (selected) setDate(selected);
        }}
      >
        <label>
          Reporting date
          <input
            name="date"
            type="date"
            defaultValue={date}
            max={reportingClock().today}
            required
          />
        </label>
        <button type="submit">View date</button>
      </form>
      {error && (
        <p role="alert" className="trackerAlert">
          {error}
        </p>
      )}
      {snapshot &&
        (snapshot.rows.length ? (
          <div className="trackerGrid">
            <table>
              <thead>
                <tr>
                  <th>Rep</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Report</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>{row.role === "closer" ? "Closer" : "Setter"}</td>
                    <td>{row.status}</td>
                    <td>
                      {row.metrics ? (
                        <details>
                          <summary>View report</summary>
                          <dl>
                            {Object.entries(row.metrics).map(([key, value]) => (
                              <React.Fragment key={key}>
                                <dt>{EOD_FIELDS[row.role][key] || key}</dt>
                                <dd>{value}</dd>
                              </React.Fragment>
                            ))}
                          </dl>
                          {row.notes && (
                            <p className="trackerSubmission">{row.notes}</p>
                          )}
                        </details>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No active sales rep accounts have been assigned.</p>
        ))}
    </section>
  );
}

export default function TeamWorkspace({ staff, onLogout }) {
  const [managerView, setManagerView] = useState("Daily checklist");
  const title = {
    manager: "Manager workspace",
    sales: "Sales rep workspace",
    coach: "Story coach workspace",
  }[staff.role];
  return (
    <main className="teamWorkspace">
      <header>
        <div>
          <p>Fantasy Writing Bootcamp</p>
          <h1>{title}</h1>
        </div>
        <button onClick={onLogout}>Sign out</button>
      </header>
      {staff.role === "manager" && (
        <>
          <nav aria-label="Manager workspace">
            {["Daily checklist", "Sales reporting"].map((name) => (
              <button
                key={name}
                aria-current={managerView === name ? "page" : undefined}
                onClick={() => setManagerView(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          {managerView === "Daily checklist" ? (
            <EodChecklist />
          ) : (
            <SalesReporting />
          )}
        </>
      )}
      {staff.role === "sales" && <SalesRep role={staff.salesRole} />}
      {staff.role === "coach" && <CoachingTracker coachOnly />}
    </main>
  );
}

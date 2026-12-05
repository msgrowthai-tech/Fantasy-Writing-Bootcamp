const number = (x) => (typeof x === "number" ? x : 0);
export function records(source, sheet, kind = "finance") {
  const rows = source[kind].sheets[sheet] || [];
  if (!rows.length) return [];
  const headers = rows[0].values;
  return rows
    .slice(1)
    .filter((r) => r.values[0] !== null && r.values[0] !== "")
    .map((r) =>
      Object.fromEntries([
        ...headers.map((h, i) => [h || `column_${i}`, r.values[i]]),
        ["_sourceRow", r.row],
        ["_sourceSheet", sheet],
      ]),
    );
}
export function makeModel(s, { reconciliation: liveReconciliation } = {}) {
  const get = (n) => records(s, n);
  const payments = get("Payments").map((p) => ({
    ...p,
    date: p["Paid at"]?.slice(0, 10),
    amount: number(p["Gross amount"]),
    fee: number(p["Processing fee"]),
    net: number(p["Net received"]),
    manual: p["Transaction ID"].startsWith("MANUAL-"),
  }));
  const students = get("Students"),
    roster = get("Coaching Roster"),
    contacts = records(s, "Contacts", "contacts").map((c) => ({
      name: [c["First Name"], c["Last Name"]].filter(Boolean).join(" "),
      date: c["Contact Creation Date"]?.slice(0, 10),
      source: c["UTM Source"] || "Unattributed",
      campaign: c["UTM Campaign"] || "Unattributed",
      stage: c["Contact Stage"],
      scheduling: c["Scheduling status"],
      closer: c["Current Closer Owner"] || "Unassigned",
      country: c.Country,
      sourceRow: c._sourceRow,
    }));
  const metrics = Object.fromEntries(
    get("Dashboard").map((r) => [r.METRIC, r.VALUE]),
  );
  const reconciliation = liveReconciliation || get("Reconciliation");
  const bank = Object.fromEntries(
    reconciliation.map((r) => [r.METRIC, r.VALUE]),
  );
  const calculated = bank["Calculated bank balance"];
  const actual = bank["Actual bank balance"];
  const variance = bank["Bank balance vs actual"];
  const issues = [];
  if (
    typeof calculated !== "number" ||
    typeof actual !== "number" ||
    Math.abs(calculated - actual) > 0.01 ||
    (typeof variance === "number" && Math.abs(variance) > 0.01)
  ) {
    issues.push({
      id: "bank-balance",
      severity: "Review",
      title: "Bank balance is not reconciled",
      detail: `The workbook shows calculated balance ${typeof calculated === "number" ? "$" + calculated : "unknown"} and actual balance ${typeof actual === "number" ? "$" + actual : "unknown"}.`,
      source: "Reconciliation · bank balance rows",
    });
  }
  const rosterEmails = new Set(
    roster.map((r) => r.Email?.toLowerCase()).filter(Boolean),
  );
  for (const student of students) {
    const email = student["Email (unique)"]?.toLowerCase();
    if (email && student.Coach && !rosterEmails.has(email))
      issues.push({
        id: `roster-gap:${email}`,
        severity: "Review",
        title: `${student.Student} is missing from the coaching roster`,
        detail: `Assigned to ${student.Coach} in Students. There is no matching coaching compensation roster entry.`,
        source: "Students / Coaching Roster",
      });
  }
  for (const assignment of roster.filter(
    (row) =>
      row.Email && !row["Start date"] && row["Payment verified?"] === "YES",
  ))
    issues.push({
      id: `coach-start:${assignment.Email.toLowerCase()}`,
      severity: "Pending",
      title: `${assignment.Student} has not started coaching`,
      detail:
        "The coaching roster has no start date. No coaching accrual is calculated.",
      source: `Coaching Roster · row ${assignment._sourceRow}`,
    });
  for (const payment of payments.filter((row) => row.manual))
    issues.push({
      id: `manual:${payment["Transaction ID"]}`,
      severity: "Review",
      title: `Manual payment · ${payment.Student}`,
      detail: payment.Notes,
      source: `Payments · row ${payment._sourceRow}`,
    });
  const missingNet = payments.filter(
    (payment) =>
      payment["Net received"] == null || payment["Net received"] === "",
  ).length;
  if (missingNet) {
    issues.push({
      id: "payments-missing-net",
      severity: "Review",
      title: "Payments missing net receipts",
      detail: `${missingNet} payment rows have no recorded net amount. Net receipts total the recorded values.`,
      source: "Payments",
    });
  }
  const sums = {
    cash: payments
      .filter((p) => p.Status?.trim().toLowerCase() === "succeeded")
      .reduce((a, p) => a + p.amount, 0),
    fees: payments.reduce((a, p) => a + p.fee, 0),
    net: payments.reduce((a, p) => a + p.net, 0),
  };
  for (const [key, label] of [
    ["cash", "Lifetime cash collected"],
    ["fees", "Lifetime processing fees"],
    ["net", "Lifetime net receipts"],
  ])
    if (Math.abs(sums[key] - metrics[label]) > 0.01)
      issues.push({
        id: `totals-difference:${key}`,
        severity: "Review",
        title: `${label} differs from detail`,
        detail: `Payments total ${sums[key]}; dashboard cached value ${metrics[label]}.`,
        source: "Dashboard / Payments",
      });
  return {
    asOf: s.asOf,
    importedAt: s.importedAt,
    storage: "local",
    payments,
    students,
    roster,
    contacts,
    metrics,
    issues,
    coaches: get("Coaches Balances").filter((r) => r.Coach !== "TOTAL"),
    commissions: get("Commission Balances"),
    coachLedger: get("Coach Compensation Ledger"),
    commissionLedger: get("Commission Ledger"),
    payouts: get("Payouts"),
    pauses: get("Student Pauses"),
    offers: get("Offers"),
    team: get("Team"),
    inventory: Object.entries(s.finance.sheets).map(([name, rows]) => ({
      name,
      rows: rows.length - 1,
    })),
    hashes: { finance: s.finance.sha256, contacts: s.contacts.sha256 },
  };
}
export function coachPeriods(ledger, roster) {
  const assignments = new Map(roster.map((row) => [row.Email?.toLowerCase(), row]));
  const periods = {};
  for (const row of ledger) {
    const period = row["Period start"]?.slice(0, 10);
    if (!period) continue;
    const email = row["Student email"]?.toLowerCase();
    const assignment = assignments.get(email);
    const amount = number(row["Amount due"]);
    const paid = number(row["Paid amount"]);
    (periods[period.slice(0, 7)] ??= []).push({
      student: assignment?.Student || email,
      email,
      coach: row.Coach,
      program: row.Program || assignment?.Program,
      rate: number(assignment?.["Monthly rate"]),
      pausedDays: number(row["Paused days"]),
      period,
      amount,
      paid,
      outstanding: Math.max(0, Math.round((amount - paid) * 100) / 100),
      status: row.Status,
    });
  }
  return periods;
}
export function coachAccrual(roster, pauses, month) {
  const [y, m] = month.split("-").map(Number),
    days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const first = `${month}-01`,
    last = `${month}-${days}`;
  return roster
    .filter(
      (r) =>
        r["Start date"] &&
        r["Monthly rate"] > 0 &&
        r["Payment verified?"] === "YES",
    )
    .flatMap((r) => {
      const start = r["Start date"].slice(0, 10),
        sy = +start.slice(0, 4),
        sm = +start.slice(5, 7),
        elapsed = (y - sy) * 12 + m - sm;
      if (start > last || elapsed < 0 || elapsed >= r["Duration (months)"])
        return [];
      const paused = new Set();
      for (const p of pauses.filter((p) => p["Student email"] === r.Email))
        for (let d = 1; d <= days; d++) {
          const day = `${month}-${String(d).padStart(2, "0")}`;
          if (
            day >= p["Pause start"]?.slice(0, 10) &&
            day <= (p["Pause end"]?.slice(0, 10) || last)
          )
            paused.add(day);
        }
      const amount =
        Math.round(((r["Monthly rate"] * (days - paused.size)) / days) * 100) /
        100;
      return [
        {
          student: r.Student,
          email: r.Email,
          coach: r.Coach,
          program: r.Program,
          rate: r["Monthly rate"],
          pausedDays: paused.size,
          amount,
          period: first,
          payout: new Date(Date.UTC(y, m, 5)).toISOString().slice(0, 10),
        },
      ];
    });
}

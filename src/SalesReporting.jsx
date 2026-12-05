import React, { useEffect, useState } from "react";

const reports = {
  closer: {
    name: "Closer EOD",
    sheet: "Admission Officer EOD Reports",
    metrics: {
      dials: "Outbound dials",
      scheduled: "Calls scheduled",
      shown: "Calls shown",
      qualified: "Qualified leads",
      offers: "Offers given",
      closes: "Deals closed",
      cash: "Cash collected",
      revenue: "Revenue generated",
    },
    rates: [
      ["Show rate", "shown", "scheduled"],
      ["Qualification rate", "qualified", "shown"],
      ["Offer rate", "offers", "shown"],
      ["Call close rate", "closes", "shown"],
      ["Offer close rate", "closes", "offers"],
    ],
  },
  setter: {
    name: "Setter EOD",
    sheet: "Enrollment Specelist EOD",
    metrics: {
      dials: "Outbound dials",
      connections: "Connections",
      answered: "Answered connections",
      conversations: "2+ minute conversations",
      quality: "5+ minute conversations",
      appointments: "Appointments set",
      calendar: "Calls on calendar",
      closes: "Deals closed",
      cash: "Cash collected",
      revenue: "Revenue generated",
    },
    rates: [
      ["Answer rate", "answered", "dials"],
      ["Appointment rate", "appointments", "conversations"],
    ],
  },
  outcomes: {
    name: "Call outcomes",
    sheet: "Call Outcome Form",
    metrics: {
      calls: "Calls reported",
      offers: "Offers given",
      won: "Won",
      open: "Open",
      lost: "Lost",
      cash: "Cash collected",
      revenue: "Revenue generated",
    },
    rates: [
      ["Offer rate", "offers", "calls"],
      ["Call win rate", "won", "calls"],
    ],
  },
  manual: {
    name: "Manual closer tracker",
    sheet: "Michael, William, and Tate daily tracker tabs",
    metrics: {
      scheduled: "Calls scheduled",
      shown: "Live calls",
      offers: "Offers",
      deposits: "Deposits",
      closes: "Closes",
      cash: "Total collected",
      revenue: "Total revenue",
      lite_units: "Lite sold",
      lite_cash: "Lite collected",
      lite_revenue: "Lite revenue",
      flagship_units: "Flagship sold",
      flagship_cash: "Flagship collected",
      flagship_revenue: "Flagship revenue",
      vip_units: "VIP sold",
      vip_cash: "VIP collected",
      vip_revenue: "VIP revenue",
    },
    rates: [
      ["Show rate", "shown", "scheduled"],
      ["Offer rate", "offers", "shown"],
      ["Call close rate", "closes", "shown"],
      ["Offer close rate", "closes", "offers"],
      ["Collected / revenue", "cash", "revenue"],
    ],
  },
};

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
function format(value, key) {
  if (value == null) return "—";
  return /cash|revenue/.test(key)
    ? currency.format(value)
    : number.format(value);
}

export function aggregateSales(rows, keys) {
  return Object.fromEntries(
    keys.map((key) => {
      const values = rows.map((row) => row[key]).filter(Number.isFinite);
      return [
        key,
        values.length
          ? values.reduce((total, value) => total + value, 0)
          : null,
      ];
    }),
  );
}

function includeManualTotals(row) {
  return {
    ...row,
    ...aggregateSales(
      ["lite", "flagship", "vip"].map((product) => ({
        cash: row[product + "_cash"],
        revenue: row[product + "_revenue"],
      })),
      ["cash", "revenue"],
    ),
  };
}

export default function SalesReporting() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [kind, setKind] = useState("closer");
  const [rep, setRep] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dateError, setDateError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sales-report", { signal: controller.signal })
      .then((response) => {
        if (!response.ok)
          throw new Error("Sales reporting data couldn’t load.");
        return response.json();
      })
      .then(setData)
      .catch((cause) => {
        if (cause.name !== "AbortError") setError(cause.message);
      });
    return () => controller.abort();
  }, []);

  if (!data)
    return (
      <section className="panel tracker">
        <p role={error ? "alert" : "status"}>
          {error || "Loading sales reporting…"}
        </p>
      </section>
    );
  const report = reports[kind];
  const options = Object.keys(report.metrics);
  const sourceRows = data.sources[kind];
  const names = [...new Set(sourceRows.map((row) => row.rep))].sort();
  const rows = sourceRows
    .filter(
      (row) =>
        (!rep || row.rep === rep) &&
        (!from || row.date >= from) &&
        (!to || row.date <= to),
    )
    .map((row) => (kind === "manual" ? includeManualTotals(row) : row));
  const totals = aggregateSales(rows, options);
  const groups = Object.groupBy(rows, (row) => row.rep);
  const individual = Object.entries(groups)
    .map(([name, items]) => ({
      name,
      count: items.length,
      totals: aggregateSales(items, options),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const datedRows = [...rows].sort(
    (a, b) => b.date.localeCompare(a.date) || a.rep.localeCompare(b.rep),
  );

  return (
    <section className="panel tracker" aria-label="Sales team reporting">
      <nav className="trackerTabs" aria-label="Sales reports">
        {Object.entries(reports).map(([key, value]) => (
          <button
            key={key}
            aria-current={kind === key ? "page" : undefined}
            onClick={() => {
              setKind(key);
              setRep("");
            }}
          >
            {value.name}
          </button>
        ))}
      </nav>
      <form
        className="trackerFilters"
        onSubmit={(event) => {
          event.preventDefault();
          const dates = new FormData(event.currentTarget);
          const first = dates.get("from");
          const last = dates.get("to");
          if (first && last && first > last) {
            setDateError("The start date must be on or before the end date.");
            return;
          }
          setDateError("");
          setFrom(first);
          setTo(last);
        }}
        onReset={() => {
          setRep("");
          setFrom("");
          setTo("");
          setDateError("");
        }}
      >
        <label>
          Representative
          <select value={rep} onChange={(e) => setRep(e.target.value)}>
            <option value="">All representatives</option>
            {names.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          From
          <input type="date" name="from" />
        </label>
        <label>
          To
          <input type="date" name="to" />
        </label>
        <div className="trackerActions">
          <button type="submit">Apply dates</button>
          <button type="reset">Clear filters</button>
        </div>
      </form>
      {dateError && (
        <p role="alert" className="trackerAlert">
          {dateError}
        </p>
      )}
      <h3>{report.name} overview</h3>
      <p>
        Source: {report.sheet} · {rows.length}{" "}
        {kind === "outcomes" ? "call outcomes" : "reporting rows"}. Cash and
        revenue reflect this source.
      </p>
      {rows.length ? (
        <>
          <dl className="trackerStats">
            {options
              .slice(0, kind === "manual" ? 7 : options.length)
              .map((key) => (
                <div key={key}>
                  <dt>{report.metrics[key]}</dt>
                  <dd>{format(totals[key], key)}</dd>
                </div>
              ))}
          </dl>
          <dl className="trackerStats">
            {report.rates.map(([label, numerator, denominator]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {!totals[denominator] || totals[numerator] == null
                    ? "—"
                    : `${number.format((100 * totals[numerator]) / totals[denominator])}%`}
                </dd>
              </div>
            ))}
          </dl>
          <h3>By representative</h3>
          <div className="trackerGrid">
            <table>
              <thead>
                <tr>
                  <th>Representative</th>
                  <th>Rows</th>
                  {options.map((key) => (
                    <th key={key}>{report.metrics[key]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {individual.map((person) => (
                  <tr key={person.name}>
                    <td>
                      <button onClick={() => setRep(person.name)}>
                        {person.name}
                      </button>
                    </td>
                    <td>{person.count}</td>
                    {options.map((key) => (
                      <td key={key}>{format(person.totals[key], key)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>
            {kind === "outcomes"
              ? "Reported call outcomes"
              : "Daily source rows"}
          </h3>
          <div className="trackerGrid">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Representative</th>
                  {options.map((key) => (
                    <th key={key}>{report.metrics[key]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {datedRows.map((row) => (
                  <tr key={row.row ?? row.rep + row.date}>
                    <td>{row.date}</td>
                    <td>{row.rep}</td>
                    {options.map((key) => (
                      <td key={key}>{format(row[key], key)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="trackerEmpty">No records match these filters.</p>
      )}
    </section>
  );
}

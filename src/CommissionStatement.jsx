import React, { useState } from "react";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});
const dateLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export default function CommissionStatement({ ledger, payments, period }) {
  const [selectedRep, setSelectedRep] = useState("");
  const paymentById = new Map(payments.map((payment) => [payment["Transaction ID"], payment]));
  const byRep = new Map();
  for (const entry of ledger) {
    const id = entry["Transaction ID"];
    const payment = paymentById.get(id);
    if (!payment) continue;
    for (const role of ["Closer", "Setter"]) {
      const rep = entry[role]?.trim();
      const cents = Math.round(Number(entry[role.toLowerCase() + " earned"]) * 100);
      if (!rep || !Number.isFinite(cents) || cents === 0) continue;
      if (!byRep.has(rep)) byRep.set(rep, []);
      byRep.get(rep).push({ id, payment, role, cents });
    }
  }
  const reps = [...byRep.keys()].sort((a, b) => a.localeCompare(b));
  const rep = byRep.has(selectedRep) ? selectedRep : reps[0];
  const rows = (byRep.get(rep) ?? []).sort((a, b) => a.payment.date.localeCompare(b.payment.date));
  const subtotal = (role) => rows.reduce((cents, row) => cents + (row.role === role ? row.cents : 0), 0);
  const closer = subtotal("Closer");
  const setter = subtotal("Setter");

  return (
    <section className="panel commissionStatement">
      <div className="panelHeader commissionControls">
        <label>
          Sales representative
          <select value={rep ?? ""} disabled={!rep} onChange={(event) => setSelectedRep(event.target.value)}>
            {!rep && <option value="">No credited commissions</option>}
            {reps.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <button type="button" disabled={!rep} onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      {rep ? (
        <article className="commissionPaper">
          <header>
            <p className="commissionBrand">Fantasy Writing Bootcamp</p>
            <h2>Sales commission statement</h2>
            <h3>{rep}</h3>
            <p className="commissionPeriod">Payment dates · {period}</p>
          </header>
          <div className="commissionAmount">
            <span>Commission earned</span>
            <strong>{usd.format((closer + setter) / 100)} USD</strong>
          </div>
          <dl className="commissionBreakdown">
            <dt>Closer commission</dt><dd>{usd.format(closer / 100)}</dd>
            <dt>Setter commission</dt><dd>{usd.format(setter / 100)}</dd>
          </dl>
          <h3>Credited payments</h3>
          <div className="commissionRows" tabIndex={0} role="region" aria-label="Credited payments">
            <table>
              <thead>
                <tr><th scope="col">Date</th><th scope="col">Student</th><th scope="col">Sales role</th><th scope="col">Rate</th><th scope="col">Gross payment</th><th scope="col">Commission</th></tr>
              </thead>
              <tbody>
                {rows.map(({ id, payment, role, cents }, index) => (
                  <tr key={`${id}-${role}-${index}`}>
                    <td>{dateLabel.format(new Date(payment.date))}</td>
                    <td>{payment.Student || "Student unavailable"}</td>
                    <td>{role}</td>
                    <td>{payment.amount > 0 ? percent.format(cents / 100 / payment.amount) : "—"}</td>
                    <td>{usd.format(payment.amount)}</td>
                    <td><strong>{usd.format(cents / 100)}</strong></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row" colSpan={5}>Total commission earned</th><td><strong>{usd.format((closer + setter) / 100)}</strong></td></tr></tfoot>
            </table>
          </div>
          <p className="commissionPeriod">Amounts reflect recorded commission credits. Check Sales team balances and payout records for payment status.</p>
        </article>
      ) : <p className="commissionEmpty">No commissions recorded for the selected payment dates.</p>}
    </section>
  );
}

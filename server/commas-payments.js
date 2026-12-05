const paymentDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Chicago" });
const email = (value) => String(value ?? "").trim().toLowerCase();
const cents = (value) => Math.round(Number(value) * 100);
const matchKey = (payer, day, amount) => JSON.stringify([email(payer), day, cents(amount)]);
const providerStatuses = new Map([
  ["succeeded", "Succeeded"], ["settled", "Succeeded"], ["pending", "Pending"],
  ["waiting_on_funding", "Pending"], ["refunded", "Refunded"], ["failed", "Failed"],
]);

export function mergeCommasPayments(model, feed) {
  const byId = new Map(
    model.payments.map((payment) => [payment["Transaction ID"], payment]),
  );
  const students = new Map(
    model.students
      .filter((student) => student["Email (unique)"])
      .map((student) => [student["Email (unique)"].toLowerCase(), student]),
  );
  const manualMatches = new Map();
  for (const payment of model.payments) {
    if (!payment["Transaction ID"].startsWith("MANUAL-COMMAS-") || !email(payment.Email)) continue;
    const key = matchKey(payment.Email, payment.date, payment.amount);
    manualMatches.set(key, [...(manualMatches.get(key) || []), payment]);
  }
  const feedMatches = new Map();
  for (const entry of feed) {
    const key = matchKey(entry.payer_email, paymentDay.format(new Date(entry.paid_at)), entry.gross_amount);
    feedMatches.set(key, (feedMatches.get(key) || 0) + 1);
  }
  let additions = 0;
  let ambiguous = 0;
  let reportingThrough = model.asOf;
  let conflicting = 0;

  for (const entry of feed) {
    const date = paymentDay.format(new Date(entry.paid_at));
    const key = matchKey(entry.payer_email, date, entry.gross_amount);
    const exact = byId.get(entry.transaction_id);
    const candidates = manualMatches.get(key) || [];
    if (!exact && candidates.length && (candidates.length !== 1 || feedMatches.get(key) !== 1)) {
      ambiguous++;
      continue;
    }
    const existing = exact || candidates[0];
    const status = providerStatuses.get(String(entry.status ?? "").trim().toLowerCase().replaceAll(" ", "_"));
    if (existing) {
      if (cents(existing.amount) !== cents(entry.gross_amount)) {
        conflicting++;
        continue;
      }
      const recordedId = existing["Transaction ID"];
      byId.set(recordedId, {
        ...existing,
        Status: status || existing.Status,
        "Processing fee": entry.processing_fee ?? existing["Processing fee"],
        "Net received": entry.net_received ?? existing["Net received"],
        fee: Number(entry.processing_fee ?? existing.fee),
        net: Number(entry.net_received ?? existing.net),
        providerTransactionId: entry.transaction_id,
        _sourceSheet: "Live Commas",
      });
      continue;
    }
    const student = students.get(email(entry.payer_email));
    if (date > reportingThrough) reportingThrough = date;
    const payment = {
      "Transaction ID": entry.transaction_id,
      "Paid at": entry.paid_at,
      Email: entry.payer_email,
      Student: student?.Student || entry.payer_name,
      "Gross amount": Number(entry.gross_amount),
      "Processing fee": entry.processing_fee,
      "Net received": entry.net_received,
      Type: "payment.succeeded",
      Status: status || "Succeeded",
      Setter: student?.Setter,
      Closer: student?.Closer,
      Offer: student?.Offer || entry.product_name,
      date,
      amount: Number(entry.gross_amount),
      fee: Number(entry.processing_fee ?? 0),
      net: Number(entry.net_received ?? 0),
      manual: false,
      _sourceSheet: "Live Commas",
    };
    byId.set(entry.transaction_id, payment);
    additions++;
  }

  model.payments = [...byId.values()];
  if (additions) {
    const entries = model.payments.filter(
      (payment) => payment._sourceSheet === "Live Commas",
    );
    const unknown = entries.filter(
      (payment) => payment["Net received"] == null,
    ).length;
    if (unknown)
      model.issues.push({
        severity: "Review",
        id: "commas-awaiting-settlement",
        title: "Live Commas payments awaiting settlement details",
        detail: `${unknown} payments contribute to gross cash. Their net receipts are pending processor data.`,
        source: "Live Commas",
      });
  }
  if (ambiguous)
    model.issues.push({
      severity: "Review",
      id: "commas-ambiguous-payments",
      title: "Commas payments need a transaction ID match",
      detail: `${ambiguous} feed records matched an ambiguous Commas workbook entry and were held out to avoid double counting.`,
      source: "Payments / Live Commas",
    });
  if (conflicting)
    model.issues.push({
      severity: "Review",
      id: "commas-existing-conflicts",
      title: "Commas payments with conflicting workbook totals",
      detail: `${conflicting} transaction IDs already exist with a different amount. The workbook amounts remain in the totals pending reconciliation.`,
      source: "Payments / Live Commas",
    });
  model.livePayments = additions;
  model.reportingThrough = reportingThrough;
  return model;
}

export async function readCommasPayments(db, { since } = {}) {
  const payments = [];
  for (let offset = 0; ; offset += 500) {
    let query = db
      .from("fwb_commas_payments")
      .select("*");
    if (since) query = query.gte("paid_at", since);
    const { data, error } = await query
      .order("transaction_id")
      .range(offset, offset + 499);
    if (error) throw error;
    payments.push(...data);
    if (data.length < 500) return payments;
  }
}

export function mergeCommasPayments(model, feed) {
  const byId = new Map(
    model.payments.map((payment) => [payment["Transaction ID"], payment]),
  );
  const students = new Map(
    model.students
      .filter((student) => student["Email (unique)"])
      .map((student) => [student["Email (unique)"].toLowerCase(), student]),
  );
  let additions = 0;
  let reportingThrough = model.asOf;
  let conflicting = 0;

  for (const entry of feed) {
    const existing = byId.get(entry.transaction_id);
    if (existing) {
      if (existing.amount !== Number(entry.gross_amount)) conflicting++;
      continue;
    }
    const student = students.get(entry.payer_email?.toLowerCase());
    const date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Chicago",
    }).format(new Date(entry.paid_at));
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
      Status: "Succeeded",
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
      .select(
        "transaction_id,paid_at,gross_amount,payer_email,payer_name,product_name,processing_fee,net_received",
      );
    if (since) query = query.gte("paid_at", since);
    const { data, error } = await query
      .order("transaction_id")
      .range(offset, offset + 499);
    if (error) throw error;
    payments.push(...data);
    if (data.length < 500) return payments;
  }
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeCommasPayments } from "../server/commas-payments.js";
import { paymentSource, paymentStatus } from "../shared/payment-status.js";

const amber = {
  "Transaction ID": "MANUAL-COMMAS-FIXTURE", Email: "STUDENT@example.test",
  date: "2026-11-28", amount: 2450, Status: "pending", manual: true,
};
const entry = {
  transaction_id: "ORD-1", payer_email: "student@example.test",
  paid_at: "2026-11-28T15:00:00Z", gross_amount: "2450.00",
};
const model = (payments) => ({ payments, asOf: "2026-12-04", students: [], issues: [] });

test("recorded status is independent of the payment source", () => {
  assert.equal(paymentStatus({ ...amber, Status: "succeeded" }).label, "Succeeded");
  assert.equal(paymentStatus(amber).label, "Pending");
  assert.equal(paymentStatus({}).label, "Needs verification");
  assert.equal(paymentSource({ ...amber, "Transaction ID": "MANUAL-WISE-ABC" }), "Wise · recorded");
});

test("Commas matches a unique manual Commas payment without duplicating it", () => {
  const data = mergeCommasPayments(model([amber]), [{ ...entry, status: "refunded" }]);
  assert.equal(data.payments.length, 1);
  assert.equal(data.payments[0].Status, "Refunded");
  assert.equal(data.payments[0].providerTransactionId, "ORD-1");
  assert.equal(paymentSource(data.payments[0]), "Commas feed");
  assert.equal(mergeCommasPayments(model([amber]), [entry]).payments[0].Status, "pending");
});

test("exact amount conflicts and ambiguous matches do not overwrite existing payment evidence", () => {
  const conflict = mergeCommasPayments(model([{ ...amber, "Transaction ID": "ORD-1" }]), [
    { ...entry, gross_amount: 2449, status: "succeeded" },
  ]);
  assert.equal(conflict.payments[0].Status, "pending");
  assert.ok(conflict.issues.some((issue) => issue.id === "commas-existing-conflicts"));
  const duplicate = mergeCommasPayments(model([amber]), [entry, { ...entry, transaction_id: "ORD-2" }]);
  assert.equal(duplicate.payments.length, 1);
  assert.ok(duplicate.issues.some((issue) => issue.id === "commas-ambiguous-payments"));
});

const statuses = {
  succeeded: { label: "Succeeded", tone: "green" },
  pending: { label: "Pending", tone: "amber" },
  refunded: { label: "Refunded", tone: "amber" },
  failed: { label: "Failed", tone: "amber" },
};

export function paymentStatus(payment) {
  return statuses[String(payment.Status ?? "").trim().toLowerCase()] ||
    { label: "Needs verification", tone: "amber" };
}

export function paymentSource(payment) {
  if (payment._sourceSheet === "Live Commas") return "Commas feed";
  const id = payment["Transaction ID"] || "";
  if (id.startsWith("MANUAL-WISE-")) return "Wise · recorded";
  if (id.startsWith("MANUAL-CARD-")) return "Card · recorded";
  if (id.startsWith("MANUAL-COMMAS-") || !payment.manual) return "Commas record";
  return "Manual entry";
}

export const EOD_CUTOVER = "2026-11-28";
export const REPORTING_ZONE = "America/New_York";
export const EOD_CUTOFF_HOUR = 19;

export const EOD_FIELDS = {
  closer: {
    dials: "Outbound dials",
    scheduled: "Calls scheduled",
    shown: "Calls shown",
    qualified: "Qualified leads",
    offers: "Offers given",
    closes: "Deals closed",
    cash: "Cash collected",
    revenue: "Revenue generated",
  },
  setter: {
    dials: "Outbound dials",
    connections: "Connections",
    answered: "Connections answered",
    conversations: "Conversations (2+ minutes)",
    quality: "Quality conversations (5+ minutes)",
    appointments: "Appointments set",
    calendar: "Calls on calendar",
    closes: "Deals closed",
    cash: "Cash collected",
    revenue: "Revenue generated",
  },
};

export function reportingClock(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORTING_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return {
    today: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

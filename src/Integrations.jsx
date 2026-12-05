import React, { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";

const providers = [
  {
    id: "commas", name: "Commas", icon: "commas.ico",
    description: "Payments received by the existing Commas feed.",
    url: "https://commas.com/payments",
    setup: "Enable the existing Commas feed in the Command Center.",
  },
  {
    id: "iclosed", name: "iClosed", icon: "iclosed.svg",
    description: "Closed-won deals from the sales pipeline.",
    url: "https://developer.iclosed.io/docs/authentication",
    setup: "Create a key with Deals read access and have an administrator add it as ICLOSED_API_KEY in Cloudflare.",
  },
  {
    id: "airwallex", name: "Airwallex", icon: "airwallex.ico",
    description: "Available and pending cash by currency.",
    url: "https://www.airwallex.com/docs/developer-tools/api/manage-api-keys",
    setup: "Create a scoped key with Balances read access. Have an administrator add AIRWALLEX_CLIENT_ID and AIRWALLEX_API_KEY in Cloudflare.",
  },
];

const labels = { connected: "Connected", setup: "Setup needed", error: "Check connection" };
const count = new Intl.NumberFormat("en-US");
const money = (value, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);
const checkedTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function ProviderSummary({ id, data }) {
  if (id === "commas") return (
    <dl className="integrationMetrics">
      <div><dt>Gross from feed · 30 days</dt><dd>{money(data.gross)}</dd></div>
      <div><dt>Payments in feed · 30 days</dt><dd>{count.format(data.count)}</dd></div>
      <div><dt>Missing settlement details</dt><dd>{count.format(data.missingSettlement)}</dd></div>
    </dl>
  );
  if (id === "iclosed") return (
    <dl className="integrationMetrics">
      <div><dt>Closed-won deals · 30 days</dt><dd>{count.format(data.won)}</dd></div>
    </dl>
  );
  if (!data.balances.length) return <p>No cash balances reported.</p>;
  return (
    <dl className="integrationMetrics">
      {data.balances.map((balance) => (
        <div key={balance.currency}>
          <dt>{balance.currency} cash</dt>
          <dd>{money(balance.available, balance.currency)} available</dd>
          <dd>{money(balance.pending, balance.currency)} pending</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Integrations() {
  const [snapshot, setSnapshot] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/integrations");
      if (!response.ok) throw new Error("Unable to refresh integrations.");
      setSnapshot(await response.json());
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    refresh();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [refresh]);

  return (
    <section aria-label="Business integrations">
      <div className="sectionTitle integrationHeader">
        <div>
          <h2>Business connections</h2>
          <p>Processor activity, sales results, and bank balances from their source systems.</p>
        </div>
        <button type="button" className="integrationRefresh" onClick={refresh} disabled={busy}>
          <RefreshCw size={15} aria-hidden="true" /> {busy ? "Refreshing…" : "Refresh now"}
        </button>
      </div>
      {error && <p role="alert">Couldn’t refresh integrations. Any figures below are from the previous check.</p>}
      <div className="integrationGrid" aria-busy={busy}>
        {providers.map(({ id, name, icon, description, setup, url }) => {
          const data = snapshot?.[id];
          const status = data?.status || (busy ? "loading" : "unavailable");
          return (
            <article className="panel integrationCard" key={id}>
              <div className="integrationProvider">
                <img src={`/integrations/${icon}`} width="34" height="34" alt="" />
                <h3>{name}</h3>
                <span className={`integrationStatus ${status}`}>
                  {labels[status] || (busy ? "Checking…" : "Unavailable")}
                </span>
              </div>
              <p>{description}</p>
              {status === "connected" && <ProviderSummary id={id} data={data} />}
              {status === "setup" && <p>{setup}</p>}
              {status === "error" && <p>The source could not be read. Check access and refresh.</p>}
              <footer>
                {data?.checkedAt && <time dateTime={data.checkedAt}>Checked {checkedTime.format(new Date(data.checkedAt))}</time>}
                <a href={url} target="_blank" rel="noreferrer">
                  {status === "setup" ? "Setup guide" : "Provider"} <ExternalLink size={13} aria-hidden="true" />
                </a>
              </footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}

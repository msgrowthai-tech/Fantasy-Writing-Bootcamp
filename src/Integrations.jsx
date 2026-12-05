import React, { useCallback, useEffect, useState } from "react";
import { Plug, RefreshCw } from "lucide-react";

const providers = [
  {
    id: "commas", name: "Commas", icon: "commas.ico",
    description: "Payments received by the existing Commas feed.",
  },
  {
    id: "iclosed", name: "iClosed", icon: "iclosed.svg",
    description: "Closed-won deals from the sales pipeline.",
  },
  {
    id: "airwallex", name: "Airwallex", icon: "airwallex.ico",
    description: "Available and pending cash by currency.",
  },
];

const labels = { connected: "Connected", setup: "Setup needed", ready: "Ready to sync" };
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
  const [editing, setEditing] = useState(null);
  const [working, setWorking] = useState(null);
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    setLoadError(false);
    try {
      const response = await fetch("/api/integrations");
      if (!response.ok) throw new Error();
      setSnapshot(await response.json());
    } catch {
      setLoadError(true);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  async function submit(id, action, form) {
    setWorking(id);
    setErrors((previous) => ({ ...previous, [id]: null }));
    try {
      const response = await fetch(`/api/integrations/${id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form ? Object.fromEntries(form) : {}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to sync this provider.");
      setSnapshot((previous) => ({ ...previous, [id]: result }));
      setEditing(null);
    } catch (error) {
      setErrors((previous) => ({ ...previous, [id]: error.message }));
    } finally {
      setWorking(null);
    }
  }

  return (
    <section aria-label="Business integrations">
      <div className="sectionTitle integrationHeader">
        <div>
          <h2>Business connections</h2>
          <p>Connect your accounts and save their latest data to the Command Center.</p>
        </div>
        <button type="button" className="integrationRefresh" onClick={refresh} disabled={busy || !!working}>
          <RefreshCw size={15} aria-hidden="true" /> Reload saved data
        </button>
      </div>
      {loadError && <p role="alert">Couldn’t load the saved integrations.</p>}
      <div className="integrationGrid" aria-busy={busy || !!working}>
        {providers.map(({ id, name, icon, description }) => {
          const data = snapshot?.[id];
          const status = data?.status;
          return (
            <article className="panel integrationCard" key={id}>
              <div className="integrationProvider">
                <img src={`/integrations/${icon}`} width="34" height="34" alt="" />
                <h3>{name}</h3>
                <span className={`integrationStatus ${status || ""}`}>
                  {labels[status] || (busy ? "Checking…" : "Unavailable")}
                </span>
              </div>
              <p>{description}</p>
              {status === "connected" && <ProviderSummary id={id} data={data} />}
              {id === "commas" && status === "setup" && <p>The existing payment feed is disabled.</p>}
              {editing === id && (
                <form className="integrationForm" onSubmit={(event) => {
                  event.preventDefault();
                  submit(id, "connect", new FormData(event.currentTarget));
                }}>
                  <p>{id === "iclosed" ? "Use an iClosed key with Deals read access." : "Use an Airwallex key scoped to Balances read."}</p>
                  {id === "airwallex" && <label>Client ID<input name="clientId" type="password" autoComplete="off" required maxLength={200} disabled={!!working} /></label>}
                  <label>API key<input name="apiKey" type="password" autoComplete="off" required maxLength={1000} disabled={!!working} /></label>
                  <div className="integrationActions">
                    <button className="integrationRefresh" disabled={!!working}>Connect and sync</button>
                    <button type="button" className="integrationRefresh" disabled={!!working} onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </form>
              )}
              {errors[id] && <p role="alert">{errors[id]}</p>}
              <footer>
                {data?.checkedAt && <time dateTime={data.checkedAt}>Saved {checkedTime.format(new Date(data.checkedAt))}</time>}
                {editing !== id && status && (
                  <div className="integrationActions">
                    {status !== "setup" && <button type="button" className="integrationRefresh" disabled={busy || !!working} onClick={() => submit(id, "sync")}>
                      <RefreshCw size={15} aria-hidden="true" /> {working === id ? "Syncing…" : "Sync now"}
                    </button>}
                    {id !== "commas" && <button type="button" className="integrationRefresh" disabled={busy || !!working} onClick={() => setEditing(id)}>
                      <Plug size={15} aria-hidden="true" /> {status === "setup" ? `Connect ${name}` : "Replace key"}
                    </button>}
                  </div>
                )}
              </footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}

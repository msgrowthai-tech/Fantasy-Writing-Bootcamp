import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/montserrat/400.css";
import "@fontsource/montserrat/500.css";
import "@fontsource/montserrat/600.css";
import "@fontsource/montserrat/800.css";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Wallet,
  Users,
  BookOpen,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Download,
  Check,
  CalendarDays,
  ArrowRight,
  ShieldCheck,
  Database,
  AlertCircle,
  RefreshCw,
  Menu,
  X,
  Layers,
  LogOut,
  SlidersHorizontal,
  ExternalLink,
  TrendingUp,
  CircleDollarSign,
  Target,
  Plug,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";
import "./styles.css";
import TeamWorkspace, { EodChecklist } from "./TeamWorkspaces.jsx";
import WorkspaceOperations from "./WorkspaceOperations.jsx";
import SalesReporting from "./SalesReporting.jsx";
import { paymentSource, paymentStatus } from "../shared/payment-status.js";
import Integrations from "./Integrations.jsx";
import CoachingTracker from "./CoachingTracker.jsx";
import CommissionStatement from "./CommissionStatement.jsx";
const money = (v, d = 0) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: d,
  }).format(v || 0);
const sum = (a, key) =>
  a.reduce(
    (s, r) => s + (Number(typeof key === "function" ? key(r) : r[key]) || 0),
    0,
  );
const nav = [
  ["Overview", LayoutDashboard],
  ["Transactions", Wallet],
  ["Sales & commissions", TrendingUp],
  ["Sales team reporting", Target],
  ["Daily EOD checklist", Check],
  ["Coaching & payouts", BookOpen],
  ["Coaching tracker", Layers],
  ["Leads & marketing", Users],
  ["Data & reconciliation", Database],
  ["Integrations", Plug],
];
function Badge({ children, tone = "green" }) {
  return <span className={"badge " + tone}>{children}</span>;
}
function SignIn({ onSignedIn }) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      setPassword("");
      onSignedIn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="loading">
      <form className="loginCard" onSubmit={submit}>
        <div className="brandIcon">
          <BookOpen />
        </div>
        <div className="eyebrow">FANTASY WRITING BOOTCAMP</div>
        <h1>Your command center.</h1>
        <p>Sign in to your private business workspace.</p>
        <label>
          Work email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
          <ArrowRight size={16} />
        </button>
        <small>
          Access is restricted to authorized staff. Contact your workspace
          administrator for account access.
        </small>
      </form>
    </div>
  );
}
function readAccountCallback() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get("access_token"),
    type = params.get("type");
  if (token || params.has("error")) {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
    if (token && ["invite", "recovery"].includes(type)) return { token };
    return {
      error:
        "This setup link is invalid or expired. Request a fresh password reset link after the dashboard is live.",
    };
  }
  if (window.location.pathname === "/auth/callback")
    return {
      error:
        "No account setup token was found. Open a fresh invitation or password reset link.",
    };
  return null;
}
function AccountSetup({ callback, onDone }) {
  const [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [error, setError] = useState(callback.error || ""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: callback.token, password }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      setPassword("");
      setConfirm("");
      setDone(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="loading">
      <form className="loginCard" onSubmit={submit}>
        <div className="brandIcon">
          <BookOpen />
        </div>
        <div className="eyebrow">YOUR PRIVATE WORKSPACE</div>
        <h1>{done ? "You’re ready to sign in." : "Set your password."}</h1>
        <p>
          {done
            ? "Your password has been saved. Sign in with your work email and new password."
            : "Finish setting up your Fantasy Writing Bootcamp staff account."}
        </p>
        {callback.token && !done && (
          <>
            <label>
              New password
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label>
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {done || !callback.token ? (
          <button className="button" type="button" onClick={onDone}>
            Go to sign in
            <ArrowRight size={16} />
          </button>
        ) : (
          <button className="button" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
            <ArrowRight size={16} />
          </button>
        )}
        <small>
          Use at least 12 characters. Account links are temporary; never share
          their full URL.
        </small>
      </form>
    </div>
  );
}
function App() {
  const [callback, setCallback] = useState(readAccountCallback);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [staff, setStaff] = useState(null);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [trackerTarget, setTrackerTarget] = useState({
    view: "Review queue",
    query: "",
  });
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [page, setPage] = useState(() =>
      /^\/bootcamp-tracker\/?$/.test(window.location.pathname)
        ? "Coaching tracker"
        : /^\/sales-reporting\/?$/.test(window.location.pathname)
          ? "Sales team reporting"
          : /^\/data-reconciliation\/?$/.test(window.location.pathname)
            ? "Data & reconciliation"
            : /^\/integrations\/?$/.test(window.location.pathname)
              ? "Integrations"
              : "Overview",
    ),
    [range, setRange] = useState("All time"),
    [search, setSearch] = useState(""),
    [detail, setDetail] = useState(null),
    [mobile, setMobile] = useState(false),
    [coachMonth, setCoachMonth] = useState(""),
    [start, setStart] = useState("2026-10-01"),
    [end, setEnd] = useState("");
  const load = () => {
    setError("");
    fetch("/api/workspace")
      .then(async (response) => {
        if (response.status === 401) {
          setNeedsLogin(true);
          setStaff(null);
          setData(null);
          return;
        }
        if (!response.ok) throw new Error("Unable to open the workspace.");
        const profile = await response.json();
        setStaff(profile);
        if (profile.role !== "owner") return;
        const dashboard = await fetch("/api/dashboard");
        if (!dashboard.ok)
          throw new Error("Unable to load the financial dashboard.");
        const dashboardData = await dashboard.json();
        const months = Object.keys(dashboardData.accruals).sort();
        const currentMonth = dashboardData.asOf?.slice(0, 7);
        setCoachMonth((selected) => {
          if (months.includes(selected)) return selected;
          if (months.includes(currentMonth)) return currentMonth;
          return months.at(-1) || "";
        });
        setData(dashboardData);
        fetch("/api/reconciliation-reviews")
          .then((response) => (response.ok ? response.json() : []))
          .then(setReviews)
          .catch(() => {});
      })
      .catch((e) => setError(e.message));
  };
  const logout = async () => {
    await fetch("/api/logout", { method: "POST" });
    setStaff(null);
    setData(null);
    setNeedsLogin(true);
  };
  useEffect(() => {
    if (!callback) load();
  }, [callback]);
  useEffect(() => {
    if (!workspaceOpen) return;
    const close = (event) => {
      if (
        event.key === "Escape" ||
        (event.type === "pointerdown" &&
          !event.target.closest(".workspaceSwitcher"))
      )
        setWorkspaceOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [workspaceOpen]);
  if (callback)
    return (
      <AccountSetup
        callback={callback}
        onDone={() => {
          setCallback(null);
          setNeedsLogin(true);
          window.history.replaceState(null, "", "/");
        }}
      />
    );
  if (needsLogin)
    return (
      <SignIn
        onSignedIn={() => {
          setNeedsLogin(false);
          load();
        }}
      />
    );
  if (staff && staff.role !== "owner")
    return <TeamWorkspace staff={staff} onLogout={logout} />;
  if (!data)
    return (
      <div className="loading">
        <div className="brandIcon">
          <BookOpen />
        </div>
        <h2>Opening your command center</h2>
        <p>{error || "Reading the financial workbook…"}</p>
        {error && <button onClick={load}>Try again</button>}
      </div>
    );
  const trailingEnd = data.reportingThrough || data.asOf;
  const snapshotEnd = new Date(trailingEnd + "T00:00:00Z");
  const snapshotStart = new Date(snapshotEnd);
  snapshotStart.setUTCDate(snapshotStart.getUTCDate() - 29);
  const trailingStart = snapshotStart.toISOString().slice(0, 10);
  const availableMonths = [
    ...new Set(
      data.payments
        .map((payment) => payment.date?.slice(0, 7))
        .filter((month) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? "")),
    ),
  ]
    .sort()
    .reverse();
  const monthName = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const inRange = (date) => {
    if (!date) return false;
    if (range === "All time") return true;
    if (availableMonths.includes(range)) return date.startsWith(range);
    if (range === "Last 30 days")
      return date >= trailingStart && date <= trailingEnd;
    return date >= start && date <= (end || trailingEnd);
  };
  const payments = data.payments.filter((p) => inRange(p.date)),
    leads = data.contacts.filter((c) => inRange(c.date));
  const cash = sum(payments, "amount"),
    fees = sum(payments, "fee"),
    net = sum(payments, "net");
  const grouped = {};
  for (const p of payments) {
    const month = p.date.slice(0, 7);
    grouped[month] ??= { month, cash: 0, net: 0 };
    grouped[month].cash += p.amount;
    grouped[month].net += p.net;
  }
  const chart = Object.values(grouped).sort((a, b) =>
    a.month.localeCompare(b.month),
  );
  const selectedCommissions = data.commissionLedger.filter((r) =>
    payments.some((p) => p["Transaction ID"] === r["Transaction ID"]),
  );
  const commission = sum(selectedCommissions, "Total earned");
  const openIssues = data.issues.filter(
    (issue) =>
      reviews.find((review) => review.issue_id === issue.id)?.status !==
      "resolved",
  ).length;
  const openCoachingTracker = (view, query = "") => {
    setTrackerTarget({ view, query });
    navigate("Coaching tracker");
  };
  const navigate = (p) => {
    const routes = {
      "Coaching tracker": "/bootcamp-tracker/",
      "Sales team reporting": "/sales-reporting/",
      "Data & reconciliation": "/data-reconciliation/",
      Integrations: "/integrations/",
    };
    if (routes[p] || routes[page]) {
      window.history.replaceState(null, "", routes[p] || "/");
    }
    setPage(p);
    setWorkspaceOpen(false);
    setSearch("");
    setMobile(false);
  };
  const exportRows = (rows, filename) => {
    if (!rows.length) return;
    const keys = Object.keys(rows[0]).filter((k) => !k.startsWith("_"));
    const csv = [keys, ...rows.map((r) => keys.map((k) => r[k]))]
      .map((r) =>
        r
          .map(
            (v) =>
              '"' +
              String(
                typeof v === "string" && /^[=+@\-\t\r]/.test(v)
                  ? "'" + v
                  : (v ?? ""),
              ).replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  const table = (rows, cols, click) => (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.label}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr
                key={i}
                onClick={() => click?.(r)}
                className={click ? "clickable" : ""}
              >
                {cols.map((c) => (
                  <td key={c.label}>
                    {click && !c.label ? (
                      <button
                        type="button"
                        className="iconButton"
                        aria-label={`View payment for ${r.Student || r["Transaction ID"]}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          click(r);
                        }}
                      >
                        <ArrowUpRight size={15} />
                      </button>
                    ) : c.render ? (
                      c.render(r)
                    ) : (
                      (r[c.key] ?? "—")
                    )}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={cols.length}>
                <div className="empty">
                  No records for this selection.
                  <br />
                  <small>Try another date range or search.</small>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
  const paymentCols = [
    {
      label: "Student / payer",
      render: (r) => (
        <div className="person">
          <span className="avatar">
            {r.Student?.split(" ")
              .map((s) => s[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </span>
          <div>
            <strong>{r.Student}</strong>
            <small>{r.Offer || "Offer not recorded"}</small>
          </div>
        </div>
      ),
    },
    { label: "Payment date", key: "date" },
    { label: "Amount", render: (r) => <strong>{money(r.amount, 2)}</strong> },
    {
      label: "Source",
      render: (r) => <span>{paymentSource(r)}</span>,
    },
    {
      label: "Status",
      render: (r) => (
        <Badge tone={paymentStatus(r).tone}>{paymentStatus(r).label}</Badge>
      ),
    },
    { label: "", render: () => <ArrowUpRight size={15} /> },
  ];
  const kpi = (label, value, sub, Icon = CircleDollarSign) => (
    <div className="kpi">
      <div className="kpiTop">
        {label}
        <Icon size={17} />
      </div>
      <div className="kpiValue">{value}</div>
      <div className="kpiSub">{sub}</div>
    </div>
  );
  const transactions = () => {
    const q = search.toLowerCase();
    const rows = payments
      .filter((p) =>
        [p.Student, p.Email, p["Transaction ID"], p.Offer]
          .join(" ")
          .toLowerCase()
          .includes(q),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
    return (
      <section className="panel">
        <div className="panelHeader">
          <div>
            <h3>Payment ledger</h3>
            <p>{rows.length} records · actual payment date · USD</p>
          </div>
          <div className="actions">
            <label className="search">
              <Search size={16} />
              <input
                aria-label="Search transactions"
                placeholder="Search students or transactions"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <button
              className="button"
              onClick={() => exportRows(rows, "fwb-payments.csv")}
            >
              <Download size={15} /> Export
            </button>
          </div>
        </div>
        {table(rows, paymentCols, setDetail)}
      </section>
    );
  };
  const title = {
    Overview: "A clearer view of your business.",
    Integrations: "Integrations",
    Transactions: "Every payment. One place.",
    "Sales & commissions": "The people behind the growth.",
    "Coaching tracker": "Coaching tracker",
    "Sales team reporting": "Sales team reporting",
    "Daily EOD checklist": "Daily EOD checklist",
    "Coaching & payouts": "Support the people who support your writers.",
    "Leads & marketing": "Where the next chapter begins.",
    "Data & reconciliation": "Confidence starts with good data.",
  }[page];
  return (
    <div className="app">
      {mobile && <button className="sidebarBackdrop" aria-label="Close menu" onClick={() => setMobile(false)} />}
      <aside id="workspace-sidebar" className={mobile ? "sidebar open" : "sidebar"}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate("Overview");
          }}
        >
          <div className="brandIcon">
            <BookOpen size={23} />
          </div>
          <div>
            FANTASY WRITING<small>BOOTCAMP</small>
          </div>
        </a>
        <div className="workspaceSwitcher">
          <button
            type="button"
            className="workspace workspaceToggle"
            aria-expanded={workspaceOpen}
            aria-controls="workspace-shortcuts"
            onClick={() => setWorkspaceOpen((open) => !open)}
          >
            <span className="workspaceAvatar">JH</span>
            <span>
              <strong>Jed Herne</strong>
              <small>Business workspace</small>
            </span>
            <ChevronDown size={14} />
          </button>
          {workspaceOpen && (
            <div
              id="workspace-shortcuts"
              className="workspaceShortcuts"
              aria-label="Workspace shortcuts"
            >
              <span>Owner workspace</span>
              {[
                "Overview",
                "Data & reconciliation",
                "Integrations",
                "Coaching tracker",
                "Sales team reporting",
                "Daily EOD checklist",
              ].map((name) => (
                <button
                  key={name}
                  onClick={() =>
                    name === "Coaching tracker"
                      ? openCoachingTracker("Review queue")
                      : navigate(name)
                  }
                >
                  {name}
                </button>
              ))}
              <button onClick={logout}>Sign out</button>
            </div>
          )}
        </div>
        <p className="navLabel">WORKSPACE</p>
        <nav aria-label="Workspace">
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "navItem active" : "navItem"}
              aria-current={page === name ? "page" : undefined}
              onClick={() =>
                name === "Coaching tracker"
                  ? openCoachingTracker("Review queue")
                  : navigate(name)
              }
            >
              <Icon size={19} />
              <span>{name}</span>
              {name === "Data & reconciliation" && (
                <span className="count">{openIssues}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebarBottom">
          <div className="profile">
            <span className="workspaceAvatar">JH</span>
            <div>
              <strong>Executive workspace</strong>
              <small>Owner access</small>
            </div>
            <ShieldCheck size={17} />
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobileMenu"
              aria-label="Toggle menu"
              aria-controls="workspace-sidebar"
              aria-expanded={mobile}
              onClick={() => setMobile(!mobile)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{page}</strong>
          </div>
          <div className="topRight">
            <span className="snapshotDot" /> Imported snapshot{" "}
            <span className="divider" /> <span>USD</span>
            <div className="tinyAvatar">JH</div>
            <button aria-label="Sign out" onClick={logout}>
              <LogOut size={16} />
            </button>
          </div>
        </header>
        <div className="content">
          <div className="eyebrow">
            FANTASY WRITING BOOTCAMP <span>/</span> COMMAND CENTER
          </div>
          <div className="pageHeading">
            <div>
              <h1>{title}</h1>
              <p>
                {page === "Coaching tracker"
                  ? "Student progress, submissions, and feedback."
                  : "Your numbers, connected. Your next move, clearer."}
              </p>
            </div>
            {page !== "Coaching tracker" &&
              page !== "Sales team reporting" &&
              page !== "Daily EOD checklist" &&
              page !== "Data & reconciliation" && page !== "Integrations" && (
                <div className="filters">
                  <CalendarDays size={16} />
                  <select
                    aria-label="Date range"
                    value={range}
                    onChange={(e) => setRange(e.target.value)}
                  >
                    <option>All time</option>
                    {availableMonths.map((month) => (
                      <option key={month} value={month}>
                        {monthName.format(new Date(month + "-01T00:00:00Z"))}
                      </option>
                    ))}
                    <option>Last 30 days</option>
                    <option>Custom range</option>
                  </select>
                </div>
              )}
          </div>
          {page !== "Coaching tracker" &&
            page !== "Sales team reporting" &&
            page !== "Daily EOD checklist" &&
            range === "Custom range" && (
              <div className="customDates">
                <label>
                  From{" "}
                  <input
                    type="date"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label>
                  To{" "}
                  <input
                    type="date"
                    value={end || trailingEnd}
                    min={start}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              </div>
            )}
          {page !== "Coaching tracker" &&
            page !== "Sales team reporting" &&
            page !== "Daily EOD checklist" &&
            page !== "Data & reconciliation" && page !== "Integrations" && (
              <div className="sourceStrip">
                <span>
                  <span className="snapshotDot" /> Data through {trailingEnd}{" "}
                  <span className="stripDivider">·</span>{" "}
                  {data.livePayments
                    ? "Workbook + iClosed + Commas"
                    : "Workbook + iClosed export"}
                </span>
                <button onClick={() => navigate("Data & reconciliation")}>
                  View data sources <ArrowUpRight size={13} />
                </button>
              </div>
            )}
          {page === "Coaching tracker" && (
            <CoachingTracker
              key={trackerTarget.view + trackerTarget.query}
              initialView={trackerTarget.view}
              initialQuery={trackerTarget.query}
            />
          )}
          {page === "Integrations" && <Integrations />}
          {page === "Sales team reporting" && <SalesReporting />}
          {page === "Daily EOD checklist" && <EodChecklist />}
          {page === "Overview" && (
            <>
              <div className="sectionTitle">
                <h2>Financial overview</h2>
                <span>
                  {range} <span className="dotSep">·</span> USD
                </span>
              </div>
              <div className="kpiGrid">
                {kpi(
                  "Cash collected",
                  money(cash),
                  `${payments.length} recorded payments`,
                  Wallet,
                )}
                {kpi(
                  "Net receipts",
                  money(net),
                  `${money(fees, 2)} in processing fees`,
                  ArrowDownLeft,
                )}
                {kpi(
                  "Contract value",
                  money(data.metrics["Lifetime contract value"]),
                  "Lifetime · workbook enrollment total",
                  Target,
                )}
                {kpi(
                  "New leads",
                  leads.length.toLocaleString(),
                  "By contact creation date",
                  Users,
                )}
              </div>
              <div className="overviewGrid">
                <section className="panel chartPanel">
                  <div className="panelHeader">
                    <div>
                      <h3>Cash collection</h3>
                      <p>A view of the revenue coming in.</p>
                    </div>
                    <span className="chartBadge">Monthly</span>
                  </div>
                  <div className="chartTotal">
                    {money(cash)}
                    <span>gross collected</span>
                  </div>
                  <div className="chart">
                    <ResponsiveContainer width="100%" height={230}>
                      <AreaChart
                        data={chart}
                        margin={{ top: 15, right: 15, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="cashFill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#B0785F"
                              stopOpacity={0.25}
                            />
                            <stop
                              offset="100%"
                              stopColor="#B0785F"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          vertical={false}
                          stroke="#ece6df"
                          strokeDasharray="3 5"
                        />
                        <XAxis
                          dataKey="month"
                          tickFormatter={(v) =>
                            new Date(v + "-02").toLocaleDateString("en-US", {
                              month: "short",
                            })
                          }
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 12, fill: "#8e8177" }}
                          dy={10}
                        />
                        <YAxis
                          tickFormatter={(v) => "$" + v / 1000 + "k"}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11, fill: "#8e8177" }}
                          width={53}
                        />
                        <Tooltip
                          formatter={(v) => money(v, 2)}
                          contentStyle={{
                            border: "1px solid #e4dbd2",
                            borderRadius: 10,
                          }}
                        />
                        <Area
                          isAnimationActive={false}
                          type="monotone"
                          name="Gross collected"
                          dataKey="cash"
                          stroke="#B0785F"
                          strokeWidth={3}
                          fill="url(#cashFill)"
                          dot={{
                            r: 4,
                            fill: "#B0785F",
                            stroke: "#fff",
                            strokeWidth: 2,
                          }}
                        />
                        <Area
                          isAnimationActive={false}
                          type="monotone"
                          name="Net receipts"
                          dataKey="net"
                          stroke="#b5b49e"
                          strokeWidth={2}
                          strokeDasharray="5 5"
                          fill="transparent"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="legend">
                    <span>
                      <i />
                      Gross collected
                    </span>
                    <span>
                      <i className="sage" />
                      Net receipts
                    </span>
                    <small>Source: Payments tab</small>
                  </div>
                </section>
                <section className="panel moneyPanel">
                  <div className="panelHeader">
                    <div>
                      <h3>Where the money goes</h3>
                      <p>Lifetime recorded financial position</p>
                    </div>
                    <Layers size={18} />
                  </div>
                  <div className="waterfall">
                    <div>
                      <span>Net receipts</span>
                      <strong>
                        {money(data.metrics["Lifetime net receipts"], 2)}
                      </strong>
                    </div>
                    <div>
                      <span>Sales commissions earned</span>
                      <strong>
                        −{" "}
                        {money(
                          data.metrics["Setter commissions earned"] +
                            data.metrics["Closer commissions earned"],
                          2,
                        )}
                      </strong>
                    </div>
                    <div>
                      <span>Coaching compensation</span>
                      <strong>
                        − {money(data.metrics["Coach expense earned"], 2)}
                      </strong>
                    </div>
                    <div>
                      <span>Transfer fees</span>
                      <strong>
                        − {money(data.metrics["Transfer fees"], 2)}
                      </strong>
                    </div>
                    <div>
                      <span>Recorded operating expenses</span>
                      <strong>
                        {money(data.metrics["Operating expenses"], 2)}
                      </strong>
                    </div>
                  </div>
                  <div className="profit">
                    <span>
                      Estimated operating profit{" "}
                      <Badge tone="neutral">Workbook</Badge>
                    </span>
                    <strong>
                      {money(data.metrics["Estimated operating profit"], 2)}
                    </strong>
                    <small>
                      Accrued costs against receipts. Expenses and bank data
                      incomplete.
                    </small>
                  </div>
                  <button
                    className="textButton"
                    onClick={() => navigate("Data & reconciliation")}
                  >
                    Explore financial records <ArrowRight size={15} />
                  </button>
                </section>
              </div>
              <div className="lowerGrid">
                <section className="panel obligations">
                  <div className="panelHeader">
                    <div>
                      <h3>On the horizon</h3>
                      <p>Outstanding obligations in the workbook</p>
                    </div>
                    <CalendarDays size={18} />
                  </div>
                  <button
                    className="obligationRow"
                    onClick={() => navigate("Coaching & payouts")}
                  >
                    <span className="obligationIcon">
                      <BookOpen size={20} />
                    </span>
                    <div>
                      <strong>Coach compensation</strong>
                      <small>October · scheduled November 5</small>
                    </div>
                    <div className="right">
                      <strong>
                        {money(data.metrics["Unpaid coaches"], 2)}
                      </strong>
                      <Badge tone="amber">Unrecorded payment</Badge>
                    </div>
                    <ChevronRight size={16} />
                  </button>
                  <button
                    className="obligationRow"
                    onClick={() => navigate("Sales & commissions")}
                  >
                    <span className="obligationIcon sageBg">
                      <Users size={20} />
                    </span>
                    <div>
                      <strong>Sales commissions</strong>
                      <small>Biweekly · dates need confirmation</small>
                    </div>
                    <div className="right">
                      <strong>
                        {money(data.metrics["Unpaid commissions"], 2)}
                      </strong>
                      <Badge tone="neutral">Outstanding</Badge>
                    </div>
                    <ChevronRight size={16} />
                  </button>
                </section>
                <section className="attention">
                  <div className="attentionHead">
                    <span className="attentionIcon">
                      <AlertCircle size={19} />
                    </span>
                    <Badge tone="amber">{openIssues} items to review</Badge>
                  </div>
                  <h3>
                    A little attention,
                    <br />a clearer picture.
                  </h3>
                  <p>
                    Manual payments, roster gaps, and bank reconciliation need a
                    second look.
                  </p>
                  <button onClick={() => navigate("Data & reconciliation")}>
                    Review exceptions <ArrowRight size={16} />
                  </button>
                </section>
              </div>
              <section className="panel">
                <div className="panelHeader">
                  <div>
                    <h3>Recent payments</h3>
                    <p>The latest chapters in your growth.</p>
                  </div>
                  <button
                    className="textButton"
                    onClick={() => navigate("Transactions")}
                  >
                    View all transactions <ArrowRight size={15} />
                  </button>
                </div>
                {table(
                  [...payments]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .slice(0, 5),
                  paymentCols,
                  setDetail,
                )}
              </section>
            </>
          )}
          {page === "Transactions" && (
            <>
              <div className="kpiGrid three">
                {kpi(
                  "Gross collected",
                  money(cash, 2),
                  "Successful payments, signed amounts",
                )}
                {kpi(
                  "Processing fees",
                  money(fees, 2),
                  "Recorded fees · some manual fees provisional",
                )}
                {kpi(
                  "Net receipts",
                  money(net, 2),
                  "Gross less recorded processing fees",
                )}
              </div>
              {transactions()}
            </>
          )}
          {page === "Sales & commissions" && (
            <>
              <div className="kpiGrid three">
                {kpi(
                  "Commissions earned",
                  money(commission, 2),
                  "Selected payment dates · source ledger",
                )}
                {kpi(
                  "Commissions paid",
                  money(data.metrics["Total commissions paid"], 2),
                  "Lifetime · recorded payout batches",
                )}
                {kpi(
                  "Outstanding commissions",
                  money(data.metrics["Unpaid commissions"], 2),
                  "Lifetime · not bank reconciled",
                )}
              </div>
              <CommissionStatement
                ledger={selectedCommissions}
                payments={payments}
                period={
                  range === "Custom range" ? `${start} to ${end || trailingEnd}`
                    : range === "Last 30 days" ? `${trailingStart} to ${trailingEnd}`
                    : availableMonths.includes(range) ? monthName.format(new Date(`${range}-01`))
                    : range
                }
              />
              <section className="panel">
                <div className="panelHeader">
                  <div>
                    <h3>Sales team balances</h3>
                    <p>
                      Lifetime balances by role. A person may hold multiple
                      roles.
                    </p>
                  </div>
                  <Badge tone="neutral">Biweekly</Badge>
                </div>
                {table(data.commissions, [
                  { label: "Representative", key: "Rep" },
                  { label: "Role", key: "Role" },
                  {
                    label: "Earned",
                    render: (r) => money(r["Total earned"], 2),
                  },
                  {
                    label: "Paid",
                    render: (r) => money(r["Paid commissions"], 2),
                  },
                  {
                    label: "Outstanding",
                    render: (r) => (
                      <strong>{money(r["Unpaid balance"], 2)}</strong>
                    ),
                  },
                  {
                    label: "Status",
                    render: (r) => (
                      <Badge
                        tone={
                          r["Ready for payout"] === "DUE" ? "amber" : "green"
                        }
                      >
                        {r["Ready for payout"]}
                      </Badge>
                    ),
                  },
                ])}
              </section>
              <section className="panel">
                <div className="panelHeader">
                  <div>
                    <h3>Cash attributed · trailing 30 days</h3>
                    <p>
                      {trailingStart} to {trailingEnd} · setter and closer roles
                      shown separately
                    </p>
                  </div>
                </div>
                {table(
                  [
                    ...new Set(
                      data.payments
                        .flatMap((p) => [p.Setter, p.Closer])
                        .filter(Boolean),
                    ),
                  ].map((name) => ({
                    name,
                    setter: sum(
                      data.payments.filter(
                        (p) =>
                          p.Setter === name &&
                          p.date >= trailingStart &&
                          p.date <= trailingEnd,
                      ),
                      "amount",
                    ),
                    closer: sum(
                      data.payments.filter(
                        (p) =>
                          p.Closer === name &&
                          p.date >= trailingStart &&
                          p.date <= trailingEnd,
                      ),
                      "amount",
                    ),
                  })),
                  [
                    { label: "Representative", key: "name" },
                    {
                      label: "Setter-attributed cash",
                      render: (r) => money(r.setter, 2),
                    },
                    {
                      label: "Closer-attributed cash",
                      render: (r) => money(r.closer, 2),
                    },
                  ],
                )}
              </section>
              <section className="panel">
                <div className="panelHeader">
                  <div>
                    <h3>Recorded payout history</h3>
                    <p>Source: Payouts · does not verify bank settlement</p>
                  </div>
                </div>
                {table(data.payouts, [
                  { label: "Representative", key: "Rep" },
                  { label: "Role", key: "Role" },
                  { label: "Date", render: (r) => r.Date?.slice(0, 10) },
                  {
                    label: "Gross commission",
                    render: (r) => money(r["Gross commissions"], 2),
                  },
                  {
                    label: "Transfer fee",
                    render: (r) => money(r["Transfer fee"], 2),
                  },
                  { label: "Status", render: (r) => <Badge>{r.Status}</Badge> },
                ])}
              </section>
            </>
          )}
          {page === "Coaching & payouts" && (
            <>
              <div className="kpiGrid three">
                {kpi(
                  "Assigned roster",
                  data.roster.length,
                  "Includes unpaid coach arrangements",
                  Users,
                )}
                {kpi(
                  "Recorded October earned",
                  money(data.metrics["Coach expense earned"], 2),
                  "Source ledger · retained historical result",
                )}
                {kpi(
                  "Recorded coach payments",
                  money(data.metrics["Coach payments made"], 2),
                  "No coach disbursements recorded",
                )}
              </div>
              <section className="panel">
                <div className="panelHeader">
                  <div>
                    <h3>Calendar-month compensation</h3>
                    <p>
                      Ledger amounts for each coaching month, including
                      recorded payments and outstanding balances.
                    </p>
                  </div>
                  <select
                    aria-label="Compensation month"
                    value={coachMonth}
                    onChange={(e) => setCoachMonth(e.target.value)}
                  >
                    {Object.keys(data.accruals).sort().map((month) => (
                      <option key={month} value={month}>{month}</option>
                    ))}
                  </select>
                </div>
                {table(data.accruals[coachMonth] || [], [
                  { label: "Student", key: "student" },
                  { label: "Coach", key: "coach" },
                  { label: "Program", key: "program" },
                  { label: "Monthly rate", render: (r) => money(r.rate, 2) },
                  { label: "Paused days", render: (r) => r.pausedDays },
                  {
                    label: "Amount",
                    render: (r) => <strong>{money(r.amount, 2)}</strong>,
                  },
                  { label: "Paid", render: (r) => money(r.paid, 2) },
                  { label: "Outstanding", render: (r) => money(r.outstanding, 2) },
                  { label: "Status", key: "status" },
                ])}
                <div className="tableTotal">
                  Outstanding total{" "}
                  <strong>
                    {money(sum(data.accruals[coachMonth] || [], "outstanding"), 2)}
                  </strong>
                </div>
              </section>
              <section className="panel">
                <div className="panelHeader">
                  <div>
                    <h3>Historical coach balances</h3>
                    <p>
                      Workbook snapshot · all recorded periods · bank transfers
                      not reconciled
                    </p>
                  </div>
                </div>
                {table(data.coaches, [
                  { label: "Coach", key: "Coach" },
                  { label: "Assigned students", key: "Assigned students" },
                  { label: "Started students", key: "Started students" },
                  {
                    label: "Earned to date",
                    render: (r) => money(r["Earned to date"], 2),
                  },
                  { label: "Paid", render: (r) => money(r.Paid, 2) },
                  {
                    label: "Outstanding",
                    render: (r) => money(r.Outstanding, 2),
                  },
                ])}
              </section>
            </>
          )}
          {page === "Leads & marketing" && (
            <>
              <div className="kpiGrid three">
                {kpi(
                  "New contacts",
                  leads.length,
                  "By contact creation date",
                  Users,
                )}
                {kpi(
                  "Contacts with strategy calls",
                  leads.filter((c) => c.scheduling?.includes("STRATEGY_CALL"))
                    .length,
                  "Current scheduling status; not completed calls",
                  CalendarDays,
                )}
                {kpi(
                  "Attributed contacts",
                  leads.filter((c) => c.source !== "Unattributed").length,
                  "UTM source present",
                                )}
              </div>
              <div className="overviewGrid">
                <section className="panel">
                  <div className="panelHeader">
                    <div>
                      <h3>Lead sources</h3>
                      <p>Contact count by imported UTM source</p>
                    </div>
                  </div>
                  {table(
                    Object.entries(
                      leads.reduce((a, c) => {
                        a[c.source] = (a[c.source] || 0) + 1;
                        return a;
                      }, {}),
                    )
                      .sort((a, b) => b[1] - a[1])
                      .map(([source, count]) => ({ source, count })),
                    [
                      { label: "Source", key: "source" },
                      { label: "Contacts", key: "count" },
                      {
                        label: "Share",
                        render: (r) => (
                          <div className="share">
                            <div
                              style={{
                                width:
                                  Math.max(
                                    2,
                                    (r.count / (leads.length || 1)) * 100,
                                  ) + "%",
                              }}
                            />
                            <span>
                              {Math.round(
                                (r.count / (leads.length || 1)) * 100,
                              )}
                              %
                            </span>
                          </div>
                        ),
                      },
                    ],
                  )}
                </section>
                <section className="panel">
                  <div className="panelHeader">
                    <div>
                      <h3>Monthly lead generation</h3>
                      <p>Imported contact creation date</p>
                    </div>
                  </div>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart
                      data={Object.entries(
                        leads.reduce((a, c) => {
                          const m = c.date?.slice(0, 7) || "Unknown";
                          a[m] = (a[m] || 0) + 1;
                          return a;
                        }, {}),
                      )
                        .sort()
                        .map(([month, count]) => ({ month, count }))}
                    >
                      <XAxis
                        dataKey="month"
                        tick={{ fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip />
                      <Bar
                        isAnimationActive={false}
                        dataKey="count"
                        name="Contacts"
                        fill="#B0785F"
                        radius={[5, 5, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </section>
              </div>
              <section className="panel">
                <div className="panelHeader">
                  <div>
                    <h3>Contact directory</h3>
                    <p>
                      No completed-call or close rate inferred from contact
                      statuses.
                    </p>
                  </div>
                  <label className="search">
                    <Search size={16} />
                    <input
                      aria-label="Search contacts"
                      placeholder="Find a contact"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                </div>
                {table(
                  leads
                    .filter((c) =>
                      [c.name, c.source, c.stage]
                        .join(" ")
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                    )
                    .slice(0, 100),
                  [
                    { label: "Contact", key: "name" },
                    { label: "Created", key: "date" },
                    { label: "Source", key: "source" },
                    { label: "Stage", key: "stage" },
                    {
                      label: "Scheduling status",
                      render: (r) => (
                        <Badge tone="neutral">
                          {r.scheduling || "Not recorded"}
                        </Badge>
                      ),
                    },
                    { label: "Closer", key: "closer" },
                  ],
                )}
                <div className="infoNote">
                  Showing up to 100 matching contacts. {leads.length} total in
                  the selected period.
                </div>
              </section>
            </>
          )}
          {page === "Data & reconciliation" && (
            <WorkspaceOperations
              data={data}
              reviews={reviews}
              onReview={(review) =>
                setReviews((previous) => [
                  ...previous.filter(
                    (entry) => entry.issue_id !== review.issue_id,
                  ),
                  review,
                ])
              }
              refreshDashboard={load}
              openCoachingTracker={openCoachingTracker}
            />
          )}
          <footer>
            <span>
              <BookOpen size={14} /> Built for the business behind the stories.
            </span>
            <span>
              Snapshot · {data.asOf} <span className="dotSep">·</span> Financial
              Command Center
            </span>
          </footer>
        </div>
      </main>
      {detail && (
        <div className="modalBackdrop" onClick={() => setDetail(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="detail-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panelHeader">
              <div>
                <div className="eyebrow">PAYMENT RECORD</div>
                <h2 id="detail-title">{detail.Student}</h2>
              </div>
              <button
                aria-label="Close payment details"
                className="iconButton"
                onClick={() => setDetail(null)}
              >
                <X />
              </button>
            </div>
            <div className="modalAmount">{money(detail.amount, 2)}</div>
            <Badge tone={paymentStatus(detail).tone}>{paymentStatus(detail).label}</Badge>
            <dl>
              {[
                ["Transaction ID", detail["Transaction ID"]],
                ...(detail.providerTransactionId && detail.providerTransactionId !== detail["Transaction ID"]
                  ? [["Commas transaction ID", detail.providerTransactionId]] : []),
                ["Paid at", detail["Paid at"]],
                ["Payer email", detail.Email],
                ["Offer", detail.Offer || "Not recorded"],
                [
                  "Processing fee",
                  detail["Processing fee"] == null
                    ? "Pending"
                    : money(detail.fee, 2),
                ],
                [
                  "Net received",
                  detail["Net received"] == null
                    ? "Pending"
                    : money(detail.net, 2),
                ],
                ["Setter", detail.Setter || "None recorded"],
                ["Closer", detail.Closer || "None recorded"],
                [
                  "Source",
                  detail._sourceRow
                    ? `Payments · row ${detail._sourceRow}`
                    : detail._sourceSheet,
                ],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="infoNote">{detail.Notes}</div>
            <p className="modalFoot">
              Payer and student identity can differ. This record preserves the
              workbook payer label.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);

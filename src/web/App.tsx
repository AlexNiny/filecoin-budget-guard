import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import {
  Activity, AlertTriangle, ArrowRight, Bell, Bot, Check, ChevronRight, CircleDollarSign,
  BookOpen, Database, ExternalLink, FileClock, Gauge, KeyRound, LayoutDashboard, LockKeyhole,
  Menu, Play, Plus, Power, RefreshCcw, Save, Settings, Shield, ShieldAlert, SlidersHorizontal,
  Trash2, WalletCards, Waves, X, Zap,
} from "lucide-react";
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { I18nProvider, LanguageSwitch, useI18n, type TranslationKey } from "./i18n";

echarts.use([LineChart, GridComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);

function EChart({ option, style }: { option: echarts.EChartsCoreOption; style?: CSSProperties }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    chart.setOption(option);
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(ref.current);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [option]);
  return <div ref={ref} style={style} role="img" aria-label={t("chartAria")} />;
}

type Json = Record<string, unknown>;
type Snapshot = {
  id: string; observedAt: number; funds: string; availableFunds: string; debt: string;
  lockupRatePerEpoch: string; lockupRatePerMonth: string; totalLockup: string;
  runwayInEpochs: string; runwayDays: string; grossCoverageDays: string; runwayInfinite: boolean;
  walletUsdfc: string; walletTfil: string; epoch: string;
  display: { funds: string; availableFunds: string; debt: string; monthlyRate: string; walletUsdfc: string; walletTfil: string };
};
type Wallet = {
  id: string; name: string; address: string; automationEnabled: boolean; status: string;
  privateKey: { reference: string | null; configured: boolean; matches: boolean | null };
  pollIntervalSeconds: number; gasReserveTfil: string; webhookId: string | null; activePolicyId: string | null;
  guard: { state: "allowed" | "blocked"; reason: string | null; updatedAt: number | null };
  latestSnapshot: Snapshot | null; explorerUrl: string; snapshots?: Snapshot[];
};
type Policy = { id: string; name: string; description: string | null; sourceTemplate: string | null; currentVersion: number; definition: PolicyDefinition };
type PolicyDefinition = { version: 1; rules: PolicyRule[] };
type PolicyRule = { id: string; name?: string; priority: number; when: ConditionGroup; recoverWhen?: ConditionGroup; consecutiveSamples: number; cooldownSeconds: number; actions: ActionSpec[]; recoveryActions: ActionSpec[] };
type Condition = { metric: string; op: string; value: string };
type ConditionGroup = { all?: Array<Condition | ConditionGroup>; any?: Array<Condition | ConditionGroup> };
type ActionSpec = { type: string; [key: string]: unknown };
type Webhook = { id: string; name: string; enabled: boolean; secret: { reference: string; configured: boolean } };
type AuditEvent = { id: string; walletId: string | null; type: string; severity: string; message: string; details: unknown; createdAt: number };
type ActionRow = { id: string; wallet_id: string; rule_id?: string | null; type: string; status: string; amount: string | null; tx_hash: string | null; details?: unknown; explorerUrl?: string | null; created_at: number };

class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: string; error?: string };
    throw new ApiError(response.status, body.message ?? body.error ?? `HTTP ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function cn(...names: Array<string | false | null | undefined>) { return names.filter(Boolean).join(" "); }
function short(value: string) { return `${value.slice(0, 7)}…${value.slice(-5)}`; }
function tokenAmount(raw?: string | null, digits = 2) {
  if (!raw) return "0";
  const negative = raw.startsWith("-");
  const absolute = negative ? raw.slice(1) : raw;
  const padded = absolute.padStart(19, "0");
  const whole = padded.slice(0, -18).replace(/^0+(?=\d)/, "");
  const fraction = padded.slice(-18, -18 + digits).replace(/0+$/, "");
  return `${negative ? "−" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

const navItems = [
  { to: "/", label: "navDashboard" as TranslationKey, icon: LayoutDashboard },
  { to: "/wallets", label: "navWallets" as TranslationKey, icon: WalletCards },
  { to: "/policies", label: "navPolicies" as TranslationKey, icon: SlidersHorizontal },
  { to: "/discord", label: "navDiscord" as TranslationKey, icon: Bell },
  { to: "/audit", label: "navAudit" as TranslationKey, icon: FileClock },
  { to: "/system", label: "navSystem" as TranslationKey, icon: Settings },
  { to: "/guide", label: "navGuide" as TranslationKey, icon: BookOpen },
];

export function App() {
  return <I18nProvider><AppContent /></I18nProvider>;
}

function AppContent() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ authenticated: boolean }>("/auth/me"), retry: false });
  if (me.isLoading) return <BootScreen />;
  if (me.isError) return <Login onSuccess={() => void me.refetch()} />;
  return <Shell />;
}

function BootScreen() {
  const { t } = useI18n();
  return <main className="boot"><LanguageSwitch className="boot-language" /><div className="boot-mark"><Zap /><span>F//BG</span></div><div className="scanline" /><p>{t("boot")}</p></main>;
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const login = useMutation({
    mutationFn: () => api("/auth/login", { method: "POST", body: JSON.stringify({ password }) }),
    onSuccess,
    onError: (value) => setError(value instanceof Error ? value.message : t("loginFailed")),
  });
  return <main className="login-shell">
    <section className="login-diagram" aria-label={t("loginProductAria")}>
      <div className="brand-lockup"><span className="brand-symbol">F//BG</span><span>FILECOIN BUDGET GUARD</span></div>
      <div className="login-line"><span className="node energized">WALLET</span><i /><span className="relay">POLICY</span><i /><span className="node">FILECOIN PAY</span></div>
      <h1>{t("loginHeadline")}<br /><em>{t("loginHeadlineAccent")}</em></h1>
      <p>{t("loginDescription")}</p>
      <ul><li>{t("loginDryRun")}</li><li>JSON DSL</li><li>Fail-closed Guard</li></ul>
    </section>
    <form className="login-panel" onSubmit={(event) => { event.preventDefault(); login.mutate(); }}>
      <div className="panel-index">LOCAL ADMIN / 314159</div>
      <LanguageSwitch className="login-language" />
      <LockKeyhole size={32} />
      <h2>{t("loginConsole")}</h2>
      <p>{t("loginSession")}</p>
      <label><span>{t("adminPassword")}</span><input autoFocus type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={t("passwordPlaceholder")} /></label>
      {error && <div className="form-error">{error}</div>}
      <button className="button primary" disabled={login.isPending}>{login.isPending ? t("verifying") : t("connect")}<ArrowRight size={16} /></button>
      <small>{t("loginHint")}</small>
    </form>
  </main>;
}

function Shell() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logout = useMutation({ mutationFn: () => api("/auth/logout", { method: "POST" }), onSuccess: () => { queryClient.clear(); navigate("/"); window.location.reload(); } });
  return <div className="app-shell">
    <aside className={cn("control-rail", open && "open")}>
      <div className="rail-head"><div className="brand-symbol">F//BG</div><button className="icon-button rail-close" onClick={() => setOpen(false)} aria-label={t("closeNav")}><X /></button></div>
      <div className="network-badge"><span className="pulse-dot" /> CALIBRATION <b>314159</b></div>
      <nav>{navItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/"} onClick={() => setOpen(false)} className={({ isActive }) => cn(isActive && "active")}><Icon size={18} /><span>{t(label)}</span><ChevronRight size={14} /></NavLink>)}</nav>
      <div className="rail-foot"><div><span>NODE</span><b>LOCAL</b></div><button onClick={() => logout.mutate()}><Power size={16} /> {t("logout")}</button></div>
    </aside>
    <div className="workspace">
      <header className="topline"><button className="icon-button menu-button" onClick={() => setOpen(true)} aria-label={t("openNav")}><Menu /></button><div className="network-context"><span>NETWORK</span><strong>Filecoin Calibration</strong></div><div className="topline-status"><span className="pulse-dot" /> {t("online")}</div><LanguageSwitch /></header>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/wallets" element={<WalletsPage />} />
        <Route path="/policies" element={<PoliciesPage />} />
        <Route path="/discord" element={<DiscordPage />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="/system" element={<SystemPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  </div>;
}

function PageHead({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description: string; actions?: ReactNode }) {
  void eyebrow;
  return <div className="page-head"><div><h1>{title}</h1><p>{description}</p></div>{actions && <div className="page-actions">{actions}</div>}</div>;
}

function Dashboard() {
  const { t } = useI18n();
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => api<{ summary: Json; wallets: Wallet[]; recentActions: ActionRow[]; recentEvents: AuditEvent[]; demoSeries: number[] | null }>("/dashboard"), refetchInterval: 30_000 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? dashboard.data?.wallets.find((wallet) => wallet.id === selectedId) : dashboard.data?.wallets[0];
  const detail = useQuery({ queryKey: ["wallet", selected?.id], queryFn: () => api<{ wallet: Wallet; events: AuditEvent[]; actions: ActionRow[] }>(`/wallets/${selected!.id}`), enabled: Boolean(selected?.id), refetchInterval: 30_000 });
  if (dashboard.isLoading) return <PageLoader />;
  const data = dashboard.data!;
  const summary = data.summary as { walletCount: number; abnormalWallets: number; totalFundsDisplay: string; monthlyRateDisplay: string; minimumRunwayDays: string | null };
  const wallet = detail.data?.wallet ?? selected;
  const demo = data.wallets.length === 0;
  const runway = wallet?.latestSnapshot?.runwayDays ?? "12.4";
  const trend = demo ? data.demoSeries! : [...(wallet?.snapshots ?? [])].reverse().map((snapshot) => snapshot.runwayInfinite ? null : Number(snapshot.runwayDays));
  return <main className="page dashboard-page">
    <PageHead eyebrow="CONTROL SURFACE / 01" title={t("dashboardTitle")} description={t("dashboardDescription")} actions={<>
      {demo && <span className="demo-tag">SYNTHETIC DEMO DATA</span>}
      <select className="select-compact" value={wallet?.id ?? ""} onChange={(e) => setSelectedId(e.target.value)} disabled={demo}><option value="">{demo ? t("demoWallet") : t("selectWallet")}</option>{data.wallets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    </>} />
    <section className="summary-strip" aria-label={t("systemSummary")}>
      <Metric label={t("controlledWallets")} value={demo ? "02" : String(summary.walletCount).padStart(2, "0")} unit="WALLETS" />
      <Metric label={t("abnormalCircuits")} value={demo ? "01" : String(summary.abnormalWallets).padStart(2, "0")} unit="TRIPPED" tone={(demo || summary.abnormalWallets) ? "danger" : "ok"} />
      <Metric label={t("payFunds")} value={demo ? "18.60" : summary.totalFundsDisplay} unit="tUSDFC" />
      <Metric label={t("monthlyRate")} value={demo ? "6.82" : summary.monthlyRateDisplay} unit="tUSDFC / MO" />
      <Metric label={t("minimumRunway")} value={demo ? "12.4" : summary.minimumRunwayDays ?? "∞"} unit={t("days")} tone={Number(summary.minimumRunwayDays ?? 999) < 14 || demo ? "warning" : "ok"} />
    </section>
    <section className="power-board">
      <SingleLineDiagram wallet={wallet} demo={demo} />
      <div className="runway-instrument">
        <div className="instrument-label"><Gauge size={16} /> {t("runwayLabel")}</div>
        <div className={cn("runway-value", Number(runway) < 7 && "critical")}>{runway === "infinite" ? "∞" : runway}<small>{runway === "infinite" ? t("noActiveRate") : t("days")}</small></div>
        <div className="runway-scale"><span>0</span><i style={{ width: `${Math.min(100, Math.max(2, Number(runway) / 45 * 100))}%` }} /><span>45</span></div>
        <p>{demo ? t("demoPolicySummary") : wallet?.activePolicyId ? t("activePolicySummary") : t("noPolicySummary")}</p>
      </div>
    </section>
    <CanonicalDecisionTimeline wallet={wallet} events={detail.data?.events ?? []} actions={detail.data?.actions ?? []} />
    <section className="dashboard-lower">
      <div className="trend-panel">
        <div className="section-label"><Waves size={16} /> RUNWAY TREND <span>{t("latestSamples")}</span></div>
        <EChart style={{ height: 250 }} option={trendOption(trend.length ? trend : [0])} />
      </div>
      <div className="event-feed">
        <div className="section-label"><Activity size={16} /> RECENT ACTIONS <span>{t("policyActions")}</span></div>
        {(demo ? demoEvents(t) : data.recentEvents).slice(0, 5).map((event, index) => <EventLine key={String(event.id ?? index)} event={event as AuditEvent} />)}
        {!demo && data.recentEvents.length === 0 && <Empty text={t("waitingFirstSample")} />}
      </div>
    </section>
  </main>;
}

function objectDetails(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function epochDays(value: unknown) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return "—";
  const hundredths = BigInt(value) * 100n / 2_880n;
  return `${hundredths / 100n}.${String(hundredths % 100n).padStart(2, "0")}`;
}

function CanonicalDecisionTimeline({ wallet, events, actions }: { wallet?: Wallet; events: AuditEvent[]; actions: ActionRow[] }) {
  const { t, formatDateTime } = useI18n();
  const storage = events.find((event) => event.type === "storage.upload.confirmed");
  const completed = events.find((event) => event.type === "demo.completed");
  const entered = events.find((event) => event.type === "demo.phase.entered");
  const automation = events.find((event) => event.type === "automation.enabled");
  const dryRun = actions.find((action) => action.type === "filecoinPay.topUpToRunway" && action.status === "dry_run");
  const confirmed = actions.find((action) => action.type === "filecoinPay.topUpToRunway" && action.status === "confirmed");
  const storageDetails = objectDetails(storage?.details);
  const completedDetails = objectDetails(completed?.details);
  const enteredDetails = objectDetails(entered?.details);
  const commitHashes = Array.isArray(storageDetails.commitHashes) ? storageDetails.commitHashes.filter((hash): hash is string => typeof hash === "string") : [];
  const beforeDays = epochDays(completedDetails.beforeRunwayInEpochs);
  const afterDays = epochDays(completedDetails.afterRunwayInEpochs);
  const rate = wallet?.latestSnapshot?.display.monthlyRate ?? "—";
  const hasEvidence = Boolean(storage || dryRun || confirmed || completed);
  const verified = Boolean(storage && dryRun && automation && confirmed && completed);
  const thresholdDays = String(enteredDetails.thresholdDays ?? "35");
  const requiredSamples = String(enteredDetails.consecutiveSamples ?? "2");
  const steps = [
    { key: "observe", icon: Activity, title: t("timelineObserve"), state: storage && completed ? "confirmed" : "pending", value: completed ? `${beforeDays}d < ${thresholdDays}d` : `${rate} / MO`, body: t("timelineObserveBody", { rate, samples: dryRun ? requiredSamples : "0", required: requiredSamples }) },
    { key: "decide", icon: Bot, title: t("timelineDecide"), state: dryRun ? "confirmed" : "pending", value: dryRun ? `${tokenAmount(dryRun.amount, 6)} tUSDFC` : "DRY-RUN", body: t("timelineDecideBody") },
    { key: "transact", icon: Zap, title: t("timelineTransact"), state: confirmed && automation ? "confirmed" : automation ? "live" : "pending", value: confirmed ? `${tokenAmount(confirmed.amount, 6)} tUSDFC` : automation ? "LIVE" : "WAIT", body: t("timelineTransactBody") },
    { key: "recover", icon: Check, title: t("timelineRecover"), state: completed ? "confirmed" : "pending", value: completed ? `${afterDays} ${t("days")}` : "—", body: t("timelineRecoverBody") },
  ];
  return <section className={cn("decision-evidence", hasEvidence && "has-evidence")} aria-label={t("timelineTitle")}>
    <header className="decision-evidence-head">
      <div><h2>{t("timelineTitle")}</h2><p>{t("timelineDescription")}</p></div>
      <span className={cn("evidence-seal", verified && "verified")}><i />{verified ? t("timelineVerified") : t("timelineAwaiting")}</span>
    </header>
    {storage ? <div className="storage-anchor">
      <span><Database size={16} />{t("timelineStorageAnchor")}</span>
      <code title={String(storageDetails.pieceCid ?? "")}>{short(String(storageDetails.pieceCid ?? "PieceCID pending"))}</code>
      <b>{String(storageDetails.copies ? (storageDetails.copies as unknown[]).length : 0)} {t("timelineProviderCopies")}</b>
      <div>{commitHashes.map((hash, index) => <a key={hash} href={`https://calibration.filfox.info/en/tx/${hash}`} target="_blank" rel="noreferrer">COMMIT {index + 1}<ExternalLink size={12} /></a>)}</div>
    </div> : <div className="storage-anchor empty-anchor"><Database size={16} /><span>{t("timelineNoStorage")}</span></div>}
    <div className="decision-flow">
      {steps.map(({ key, icon: Icon, title, state, value, body }, index) => <article className={cn("decision-step", state)} key={key}>
        <div className="decision-terminal"><i /><span>{String(index + 1).padStart(2, "0")}</span></div>
        <div className="decision-step-title"><Icon size={17} /><strong>{title}</strong><span>{state.toUpperCase()}</span></div>
        <b>{value}</b>
        <p>{body}</p>
        {key === "transact" && automation && <div className="automation-evidence"><strong>LIVE AUTOMATION ENABLED</strong><time>{formatDateTime(automation.createdAt)}</time><small>{wallet?.automationEnabled ? t("timelineCurrentLive") : t("timelineCurrentDry")}</small></div>}
        {key === "transact" && confirmed?.explorerUrl && <a href={confirmed.explorerUrl} target="_blank" rel="noreferrer">{short(confirmed.tx_hash ?? "")}<ExternalLink size={13} /></a>}
        <time>{key === "observe" && storage ? formatDateTime(storage.createdAt) : key === "decide" && dryRun ? formatDateTime(dryRun.created_at) : key === "transact" && confirmed ? formatDateTime(confirmed.created_at) : key === "recover" && completed ? formatDateTime(completed.createdAt) : "—"}</time>
      </article>)}
    </div>
  </section>;
}

function Metric({ label, value, unit, tone }: { label: string; value: string; unit: string; tone?: string }) {
  return <div className={cn("metric", tone)}><span>{label}</span><strong>{value}</strong><small>{unit}</small></div>;
}

function SingleLineDiagram({ wallet, demo }: { wallet?: Wallet; demo: boolean }) {
  const { t } = useI18n();
  const blocked = demo || wallet?.guard.state === "blocked";
  const dry = demo || !wallet?.automationEnabled;
  const runway = wallet?.latestSnapshot?.runwayDays ?? "12.4";
  const debt = demo ? "0.82" : wallet?.latestSnapshot?.display.debt ?? "—";
  return <div className="single-line-wrap">
    <div className="diagram-legend"><span><i className="cyan" /> ENERGIZED</span><span><i className="amber" /> POLICY WATCH</span><span><i className="red" /> TRIPPED</span></div>
    <div className="mobile-circuit" aria-label={t("mobileCircuitAria")}>
      <div className="mobile-node wallet-node"><span>01 / WALLET</span><strong>{demo ? "24.80" : wallet?.latestSnapshot?.display.walletUsdfc ?? "—"}</strong><small>tUSDFC</small></div>
      <div className="mobile-relay"><span>PERMIT</span><strong>{dry ? "DRY" : "LIVE"}</strong></div>
      <div className="mobile-node pay-node"><span>02 / FILECOIN PAY</span><strong>{demo ? "18.60" : wallet?.latestSnapshot?.display.funds ?? "—"}</strong><small>tUSDFC</small></div>
      <div className="mobile-node debt-node"><span>DEBT</span><strong>{debt}</strong><small>tUSDFC</small></div>
      <div className="mobile-node runway-node"><span>RUNWAY</span><strong>{runway === "infinite" ? "∞" : runway}</strong><small>{runway === "infinite" ? "NO RATE" : "DAYS"}</small></div>
      <div className={cn("mobile-guard", blocked && "blocked")}><span>GUARD API</span><strong>{blocked ? "BLOCKED" : "ALLOWED"}</strong></div>
    </div>
    <svg className="single-line" viewBox="0 0 900 300" role="img" aria-labelledby="diagram-title">
      <title id="diagram-title">{t("diagramAria")}</title>
      <defs><filter id="glow"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <path className="bus base" d="M95 104H347M447 104H704" /><path className="bus current" d="M95 104H347M447 104H704" />
      <path className="branch base" d="M546 104V215H705" /><path className={cn("branch", blocked ? "trip" : "current")} d="M546 104V215H705" />
      <circle className="terminal" cx="95" cy="104" r="9"/><rect className="device" x="347" y="78" width="100" height="52"/><circle className="terminal" cx="704" cy="104" r="9"/>
      <rect className={cn("breaker", blocked && "tripped")} x="700" y="190" width="105" height="50"/>
      <path className={cn("breaker-arm", blocked && "tripped")} d={blocked ? "M713 203L790 228" : "M713 215H790"}/>
      <text x="48" y="56" className="node-id">01 / WALLET</text><text x="48" y="82" className="node-value">{demo ? "24.80" : wallet?.latestSnapshot?.display.walletUsdfc ?? "—"} tUSDFC</text>
      <text x="361" y="69" className="node-id">PERMIT RELAY</text><text x="369" y="110" className="node-value">{dry ? "DRY" : "LIVE"}</text>
      <text x="662" y="56" className="node-id">02 / FILECOIN PAY</text><text x="662" y="82" className="node-value">{demo ? "18.60" : wallet?.latestSnapshot?.display.funds ?? "—"} tUSDFC</text>
      <text x="512" y="174" className="node-id">POLICY BUS</text><text x="715" y="179" className="node-id">GUARD API</text><text x="715" y="266" className={cn("node-value", blocked && "trip-text")}>{blocked ? "BLOCKED" : "ALLOWED"}</text>
      <text x="48" y="151" className="node-note">RESERVE {demo ? "0.50" : "CONFIG"}</text><text x="662" y="151" className="node-note">RATE {demo ? "6.82 / MO" : wallet?.latestSnapshot?.display.monthlyRate ?? "—"}</text>
      <text x="48" y="174" className={cn("node-note", debt !== "0" && debt !== "0.0" && debt !== "0.00" && "trip-text")}>DEBT {debt} tUSDFC</text>
    </svg>
  </div>;
}

function trendOption(values: Array<number | null>) {
  return { animationDuration: 800, backgroundColor: "transparent", grid: { left: 40, right: 18, top: 22, bottom: 28 }, xAxis: { type: "category", data: values.map((_, index) => String(index + 1).padStart(2, "0")), axisLine: { lineStyle: { color: "#294148" } }, axisLabel: { color: "#6f8990", fontFamily: "monospace" } }, yAxis: { type: "value", splitLine: { lineStyle: { color: "rgba(72,109,117,.22)" } }, axisLabel: { color: "#6f8990" } }, tooltip: { trigger: "axis", backgroundColor: "#0a171b", borderColor: "#32dccd", textStyle: { color: "#d8f0ef" } }, series: [{ data: values, type: "line", smooth: 0.18, symbol: "circle", symbolSize: 6, lineStyle: { color: "#32dccd", width: 2 }, itemStyle: { color: "#071013", borderColor: "#32dccd", borderWidth: 2 }, areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "rgba(50,220,205,.28)" }, { offset: 1, color: "rgba(50,220,205,0)" }] } }, markLine: { silent: true, symbol: "none", label: { color: "#ffb454", formatter: "30d top-up" }, lineStyle: { color: "#ffb454", type: "dashed" }, data: [{ yAxis: 30 }, { yAxis: 7, label: { formatter: "7d critical", color: "#ff6072" }, lineStyle: { color: "#ff6072" } }] } }] };
}

function demoEvents(t: ReturnType<typeof useI18n>["t"]): Partial<AuditEvent>[] {
  return [
    { id: "d1", severity: "critical", type: "guard.state_changed", message: t("demoGuardBlocked"), createdAt: Date.now() - 56_000 },
    { id: "d2", severity: "warning", type: "topup.dry_run", message: t("demoWouldDeposit"), createdAt: Date.now() - 62_000 },
    { id: "d3", severity: "info", type: "policy.evaluated", message: t("demoPolicyEvaluated"), createdAt: Date.now() - 82_000 },
    { id: "d4", severity: "info", type: "snapshot.collected", message: t("demoSnapshot"), createdAt: Date.now() - 92_000 },
  ];
}

function EventLine({ event }: { event: AuditEvent }) {
  const { formatDateTime } = useI18n();
  return <div className="event-line"><i className={event.severity} /><div><strong>{event.message}</strong><span>{event.type}</span></div><time>{formatDateTime(event.createdAt)}</time></div>;
}

function WalletsPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const wallets = useQuery({ queryKey: ["wallets"], queryFn: () => api<{ wallets: Wallet[] }>("/wallets") });
  const policies = useQuery({ queryKey: ["policies"], queryFn: () => api<{ policies: Policy[] }>("/policies") });
  const webhooks = useQuery({ queryKey: ["webhooks"], queryFn: () => api<{ webhooks: Webhook[] }>("/webhooks") });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Wallet | "new" | null>(null);
  const selected = selectedId ?? wallets.data?.wallets[0]?.id;
  const detail = useQuery({ queryKey: ["wallet", selected], queryFn: () => api<{ wallet: Wallet; events: AuditEvent[]; actions: ActionRow[] }>(`/wallets/${selected}`), enabled: Boolean(selected), refetchInterval: 30_000 });
  const refresh = useMutation({ mutationFn: (id: string) => api(`/wallets/${id}/refresh`, { method: "POST" }), onSuccess: () => void queryClient.invalidateQueries() });
  const remove = useMutation({ mutationFn: (id: string) => api(`/wallets/${id}`, { method: "DELETE" }), onSuccess: () => { setSelectedId(null); void queryClient.invalidateQueries(); } });
  const toggleAutomation = useMutation({ mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => api(`/wallets/${id}`, { method: "PATCH", body: JSON.stringify({ automationEnabled: enabled }) }), onSuccess: () => void queryClient.invalidateQueries() });
  return <main className="page">
    <PageHead eyebrow="CONTROL SURFACE / 02" title={t("walletsTitle")} description={t("walletsDescription")} actions={<button className="button primary" onClick={() => setEditing("new")}><Plus size={16} /> {t("addWallet")}</button>} />
    <div className="split-layout wallets-layout">
      <section className="wallet-list relay-panel">
        <div className="section-label"><WalletCards size={16} /> CONTROLLED WALLETS <span>{wallets.data?.wallets.length ?? 0}</span></div>
        {wallets.data?.wallets.map((wallet, index) => <button key={wallet.id} className={cn("wallet-row", selected === wallet.id && "selected")} onClick={() => setSelectedId(wallet.id)}>
          <span className="row-index">{String(index + 1).padStart(2, "0")}</span><span className={cn("health-light", wallet.status, wallet.guard.state)} />
          <span><strong>{wallet.name}</strong><small>{short(wallet.address)}</small></span>
          <span className="row-runway">{wallet.latestSnapshot?.runwayDays ?? "—"}<small>DAYS</small></span><ChevronRight size={16} />
        </button>)}
        {wallets.data?.wallets.length === 0 && <Empty text={t("noWallets")} />}
      </section>
      <section className="wallet-detail relay-panel">
        {detail.data?.wallet ? <>
          <div className="wallet-title"><div><span className="eyebrow">{short(detail.data.wallet.address)}</span><h2>{detail.data.wallet.name}</h2></div><div className="inline-actions"><button className="icon-button" onClick={() => refresh.mutate(detail.data!.wallet.id)} title={t("sampleNow")}><RefreshCcw size={17} className={refresh.isPending ? "spin" : ""} /></button><button className="icon-button" onClick={() => setEditing(detail.data!.wallet)} title={t("edit")}><Settings size={17} /></button><a className="icon-button" href={detail.data.wallet.explorerUrl} target="_blank" rel="noreferrer" title="Explorer"><ExternalLink size={17} /></a></div></div>
          <div className="mode-switch"><div><Bot size={18} /><span><strong>{detail.data.wallet.automationEnabled ? "LIVE AUTOMATION" : "DRY-RUN"}</strong><small>{detail.data.wallet.automationEnabled ? t("liveAutomationHint") : t("dryRunHint")}</small></span></div><button className={cn("toggle", detail.data.wallet.automationEnabled && "on")} onClick={() => { const enabled = !detail.data!.wallet.automationEnabled; if (!enabled || window.confirm(t("automationConfirm"))) toggleAutomation.mutate({ id: detail.data!.wallet.id, enabled }); }} aria-label={t("toggleAutomation")}><i /></button></div>
          <div className="wallet-metrics">
            <Metric label="Filecoin Pay" value={detail.data.wallet.latestSnapshot?.display.funds ?? "—"} unit="tUSDFC" />
            <Metric label="Available" value={detail.data.wallet.latestSnapshot?.display.availableFunds ?? "—"} unit="tUSDFC" />
            <Metric label="Debt" value={detail.data.wallet.latestSnapshot?.display.debt ?? "—"} unit="tUSDFC" tone={BigInt(detail.data.wallet.latestSnapshot?.debt ?? "0") > 0n ? "danger" : "ok"} />
            <Metric label="Wallet gas" value={detail.data.wallet.latestSnapshot?.display.walletTfil ?? "—"} unit="tFIL" />
          </div>
          <div className="key-line"><KeyRound size={16} /><span>{detail.data.wallet.privateKey.reference ?? t("noPrivateKey")}</span><b className={detail.data.wallet.privateKey.configured && detail.data.wallet.privateKey.matches ? "ok-text" : "warning-text"}>{detail.data.wallet.privateKey.configured ? detail.data.wallet.privateKey.matches ? t("addressMatches") : t("addressMismatch") : t("unresolved")}</b></div>
          <div className="section-label chart-label"><Activity size={16} /> RUNWAY HISTORY <span>{t("rawSnapshots")}</span></div>
          <EChart style={{ height: 230 }} option={trendOption([...(detail.data.wallet.snapshots ?? [])].reverse().map((item) => item.runwayInfinite ? null : Number(item.runwayDays)))} />
          <div className="guard-line"><ShieldAlert size={18} /><div><span>GUARD STATE</span><strong className={detail.data.wallet.guard.state === "blocked" ? "danger-text" : "ok-text"}>{detail.data.wallet.guard.state.toUpperCase()}</strong></div><p>{detail.data.wallet.guard.reason ?? t("guardDefault")}</p></div>
          <button className="danger-link" onClick={() => { if (window.confirm(t("deleteWalletConfirm", { name: detail.data!.wallet.name }))) remove.mutate(detail.data!.wallet.id); }}><Trash2 size={15} /> {t("deleteWallet")}</button>
        </> : <Empty text={t("selectWalletDetail")} />}
      </section>
    </div>
    {editing && <WalletDrawer wallet={editing === "new" ? undefined : editing} policies={policies.data?.policies ?? []} webhooks={webhooks.data?.webhooks ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void queryClient.invalidateQueries(); }} />}
  </main>;
}

function WalletDrawer({ wallet, policies, webhooks, onClose, onSaved }: { wallet?: Wallet; policies: Policy[]; webhooks: Webhook[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ name: wallet?.name ?? "", address: wallet?.address ?? "", privateKeyEnv: wallet?.privateKey.reference ?? "", pollIntervalSeconds: wallet?.pollIntervalSeconds ?? 30, gasReserveTfil: wallet?.gasReserveTfil ?? "0.05", activePolicyId: wallet?.activePolicyId ?? "", webhookId: wallet?.webhookId ?? "" });
  const [error, setError] = useState("");
  const save = useMutation({ mutationFn: () => api(wallet ? `/wallets/${wallet.id}` : "/wallets", { method: wallet ? "PATCH" : "POST", body: JSON.stringify({ ...form, privateKeyEnv: form.privateKeyEnv || null, activePolicyId: form.activePolicyId || null, webhookId: form.webhookId || null }) }), onSuccess: onSaved, onError: (value) => setError(value instanceof Error ? value.message : t("saveFailed")) });
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: event.target.type === "number" ? Number(event.target.value) : event.target.value }) });
  return <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form className="config-drawer" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
    <div className="drawer-head"><div><span className="eyebrow">WALLET CONFIG</span><h2>{wallet ? t("editWallet") : t("connectWallet")}</h2></div><button type="button" className="icon-button" onClick={onClose}><X /></button></div>
    <label><span>{t("name")}</span><input required {...field("name")} placeholder="Alpha Storage Treasury" /></label>
    <label><span>{t("expectedAddress")}</span><input required disabled={Boolean(wallet)} {...field("address")} placeholder="0x…" /><small>{t("addressHint")}</small></label>
    <label><span>{t("privateKeyReference")}</span><input {...field("privateKeyEnv")} placeholder="CALIBRATION_WALLET_ALPHA_PRIVATE_KEY" /><small>{t("privateKeyHint")}</small></label>
    <div className="field-grid"><label><span>{t("pollingInterval")}</span><input type="number" min="10" {...field("pollIntervalSeconds")} /></label><label><span>{t("gasReserve")}</span><input {...field("gasReserveTfil")} /></label></div>
    <label><span>{t("activePolicy")}</span><select {...field("activePolicyId")}><option value="">{t("noPolicyBinding")}</option>{policies.map((policy) => <option key={policy.id} value={policy.id}>{policy.name} · v{policy.currentVersion}</option>)}</select></label>
    <label><span>{t("discordTarget")}</span><select {...field("webhookId")}><option value="">{t("noAlert")}</option>{webhooks.map((webhook) => <option key={webhook.id} value={webhook.id}>{webhook.name}{webhook.secret.configured ? " · READY" : " · MISSING"}</option>)}</select></label>
    {error && <div className="form-error">{error}</div>}
    <div className="drawer-actions"><button type="button" className="button" onClick={onClose}>{t("cancel")}</button><button className="button primary" disabled={save.isPending}><Save size={16} /> {save.isPending ? t("saving") : t("saveConfig")}</button></div>
  </form></div>;
}

function PoliciesPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const templatesQuery = useQuery({ queryKey: ["templates"], queryFn: () => api<{ templates: Array<{ id: string; name: string; description: string; policy: PolicyDefinition }> }>("/templates") });
  const policiesQuery = useQuery({ queryKey: ["policies"], queryFn: () => api<{ policies: Policy[] }>("/policies") });
  const walletsQuery = useQuery({ queryKey: ["wallets"], queryFn: () => api<{ wallets: Wallet[] }>("/wallets") });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState("");
  const [name, setName] = useState("");
  const [simulation, setSimulation] = useState<Json | null>(null);
  const selected = policiesQuery.data?.policies.find((policy) => policy.id === selectedId) ?? policiesQuery.data?.policies[0];
  const choose = (policy: Policy) => { setSelectedId(policy.id); setEditor(JSON.stringify(policy.definition, null, 2)); setName(policy.name); setSimulation(null); };
  const copy = useMutation({ mutationFn: (id: string) => api<{ policy: Policy }>(`/templates/${id}/copy`, { method: "POST", body: "{}" }), onSuccess: ({ policy }) => { void queryClient.invalidateQueries({ queryKey: ["policies"] }); choose(policy); } });
  const save = useMutation({ mutationFn: () => { const definition = JSON.parse(editor) as PolicyDefinition; return selected ? api<{ policy: Policy }>(`/policies/${selected.id}`, { method: "PUT", body: JSON.stringify({ name, definition }) }) : api<{ policy: Policy }>("/policies", { method: "POST", body: JSON.stringify({ name, definition }) }); }, onSuccess: ({ policy }) => { void queryClient.invalidateQueries({ queryKey: ["policies"] }); choose(policy); }, onError: (error) => window.alert(error instanceof Error ? error.message : t("policyValidationFailed")) });
  const simulate = useMutation({ mutationFn: ({ policyId, walletId }: { policyId: string; walletId: string }) => api<Json>(`/policies/${policyId}/simulate`, { method: "POST", body: JSON.stringify({ walletId }) }), onSuccess: setSimulation, onError: (error) => window.alert(error instanceof Error ? error.message : t("simulationFailed")) });
  const visualDefinition = useMemo(() => { try { return JSON.parse(editor) as PolicyDefinition; } catch { return selected?.definition; } }, [editor, selected]);
  return <main className="page">
    <PageHead eyebrow="CONTROL SURFACE / 03" title={t("policiesTitle")} description={t("policiesDescription")} actions={<button className="button" onClick={() => { setSelectedId(null); setName(t("customPolicy")); setEditor(JSON.stringify(templatesQuery.data?.templates[0]?.policy ?? { version: 1, rules: [] }, null, 2)); }}><Plus size={16} /> {t("newPolicy")}</button>} />
    <section className="template-bank">
      <div className="section-label"><Shield size={16} /> TEMPLATE BANK <span>{t("copyEditable")}</span></div>
      <div className="template-grid">{templatesQuery.data?.templates.map((template, index) => <article className="template-strip" key={template.id}><div className="template-number">T{index + 1}</div><div><h3>{template.name}</h3><p>{templateDescription(template.id, template.description, t)}</p><div className="template-meta"><span>{template.policy.rules.length} {t("rules")}</span><span>{template.policy.rules.flatMap((rule) => rule.actions).length} {t("actions")}</span></div></div><button className="button compact" onClick={() => copy.mutate(template.id)}>{t("copy")} <ArrowRight size={14} /></button></article>)}</div>
    </section>
    <div className="policy-workbench">
      <aside className="policy-index relay-panel"><div className="section-label">{t("policyVersions")} <span>{policiesQuery.data?.policies.length ?? 0}</span></div>{policiesQuery.data?.policies.map((policy) => <button key={policy.id} className={cn((selected?.id === policy.id) && "selected")} onClick={() => choose(policy)}><span><strong>{policy.name}</strong><small>{policy.sourceTemplate ?? "CUSTOM"}</small></span><b>v{policy.currentVersion}</b></button>)}{policiesQuery.data?.policies.length === 0 && <Empty text={t("noPolicies")} />}</aside>
      <section className="policy-editor relay-panel">
        {editor || selected ? <>
          <div className="editor-toolbar"><label><span>{t("policyName")}</span><input value={name || selected?.name || ""} onChange={(e) => setName(e.target.value)} /></label><div><select id="simulate-wallet"><option value="">{t("selectWalletSimulation")}</option>{walletsQuery.data?.wallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select><button className="button" disabled={!selected} onClick={() => { const walletId = (document.getElementById("simulate-wallet") as HTMLSelectElement).value; if (selected && walletId) simulate.mutate({ policyId: selected.id, walletId }); }}><Play size={15} /> {t("simulate")}</button><button className="button primary" onClick={() => save.mutate()}><Save size={15} /> {t("saveVersion")}</button></div></div>
          <div className="editor-split"><div className="visual-policy"><div className="section-label">{t("visualLogic")} <span>{t("nestedLogic")}</span></div>{visualDefinition?.rules.map((rule) => <RuleVisual key={rule.id} rule={rule} />)}</div><label className="json-editor"><span>{t("preciseEdit")}</span><textarea spellCheck={false} value={editor || JSON.stringify(selected?.definition, null, 2)} onChange={(e) => setEditor(e.target.value)} /></label></div>
          {simulation && <div className="simulation-result"><div className="section-label"><Play size={14} /> {t("simulationResult")}</div><pre>{JSON.stringify(simulation, null, 2)}</pre></div>}
        </> : <Empty text={t("selectPolicy")} />}
      </section>
    </div>
  </main>;
}

function RuleVisual({ rule }: { rule: PolicyRule }) {
  const { t } = useI18n();
  return <div className="rule-visual"><div className="rule-head"><span>P{rule.priority}</span><strong>{rule.name ?? rule.id}</strong><small>{t("ruleTiming", { samples: rule.consecutiveSamples, seconds: rule.cooldownSeconds })}</small></div><ConditionVisual group={rule.when} /><div className="action-bus">{rule.actions.map((action, index) => <span key={`${action.type}-${index}`}><Zap size={12} />{action.type}{action.type === "guard.setState" ? `(${String(action.state)})` : ""}</span>)}</div>{rule.recoverWhen && <div className="recovery-line"><Check size={13} /> {t("recover")} <ConditionVisual group={rule.recoverWhen} compact /></div>}</div>;
}

function templateDescription(id: string, fallback: string, t: ReturnType<typeof useI18n>["t"]) {
  if (id === "alert-only") return t("alertOnlyDescription");
  if (id === "balanced-guardian") return t("balancedDescription");
  if (id === "conservative-treasury") return t("conservativeDescription");
  return fallback;
}

function ConditionVisual({ group, compact }: { group: ConditionGroup; compact?: boolean }) {
  const mode = group.all ? "ALL" : "ANY";
  const items = group.all ?? group.any ?? [];
  return <div className={cn("condition-group", compact && "compact")}><b>{mode}</b><div>{items.map((item, index) => "metric" in item ? <span className="condition" key={index}><code>{item.metric}</code><i>{item.op}</i><strong>{item.value}</strong></span> : <ConditionVisual group={item} key={index} compact={compact} />)}</div></div>;
}

function DiscordPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const webhooks = useQuery({ queryKey: ["webhooks"], queryFn: () => api<{ webhooks: Webhook[] }>("/webhooks") });
  const wallets = useQuery({ queryKey: ["wallets"], queryFn: () => api<{ wallets: Wallet[] }>("/wallets") });
  const [form, setForm] = useState({ name: "", secretEnv: "", enabled: true });
  const [message, setMessage] = useState("");
  const create = useMutation({ mutationFn: () => api("/webhooks", { method: "POST", body: JSON.stringify(form) }), onSuccess: () => { setForm({ name: "", secretEnv: "", enabled: true }); void queryClient.invalidateQueries({ queryKey: ["webhooks"] }); } });
  const remove = useMutation({ mutationFn: (id: string) => api(`/webhooks/${id}`, { method: "DELETE" }), onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["webhooks"] }) });
  const test = useMutation({ mutationFn: (id: string) => api(`/webhooks/${id}/test`, { method: "POST", body: JSON.stringify({ walletId: wallets.data?.wallets[0]?.id }) }), onSuccess: () => setMessage(t("webhookSent")), onError: (error) => setMessage(error instanceof Error ? error.message : t("sendFailed")) });
  return <main className="page">
    <PageHead eyebrow="CONTROL SURFACE / 04" title={t("discordTitle")} description={t("discordDescription")} />
    <div className="split-layout webhook-layout"><section className="relay-panel webhook-list"><div className="section-label"><Bell size={16} /> {t("alertTargets")}</div>{webhooks.data?.webhooks.map((webhook) => <div className="webhook-row" key={webhook.id}><span className={cn("terminal-status", webhook.secret.configured && "ready")} /><div><strong>{webhook.name}</strong><code>{webhook.secret.reference}</code></div><b>{webhook.secret.configured ? t("resolved") : t("missing")}</b><button className="button compact" onClick={() => test.mutate(webhook.id)}>{t("test")}</button><button className="icon-button" onClick={() => remove.mutate(webhook.id)}><Trash2 size={15} /></button></div>)}{webhooks.data?.webhooks.length === 0 && <Empty text={t("noDiscord")} />}{message && <div className="inline-message">{message}</div>}</section>
      <form className="relay-panel webhook-form" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}><div className="section-label"><Plus size={16} /> {t("newTarget")}</div><label><span>{t("targetName")}</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Budget Critical" /></label><label><span>{t("webhookReference")}</span><input required value={form.secretEnv} onChange={(e) => setForm({ ...form, secretEnv: e.target.value.toUpperCase() })} placeholder="DISCORD_BUDGET_ALERTS_WEBHOOK" /></label><div className="secret-warning"><KeyRound size={16} /><p>{t("webhookSecretHint")}</p></div><button className="button primary"><Plus size={15} /> {t("addTarget")}</button></form></div>
  </main>;
}

function AuditPage() {
  const { t, formatDateTime } = useI18n();
  const [tab, setTab] = useState<"events" | "actions">("events");
  const events = useQuery({ queryKey: ["events"], queryFn: () => api<{ events: AuditEvent[] }>("/events?limit=200"), refetchInterval: 30_000 });
  const actions = useQuery({ queryKey: ["actions"], queryFn: () => api<{ actions: ActionRow[] }>("/actions?limit=200"), refetchInterval: 30_000 });
  return <main className="page"><PageHead eyebrow="CONTROL SURFACE / 05" title={t("auditTitle")} description={t("auditDescription")} />
    <section className="relay-panel audit-panel"><div className="audit-tabs"><button className={tab === "events" ? "active" : ""} onClick={() => setTab("events")}>{t("eventLedger")} <span>{events.data?.events.length ?? 0}</span></button><button className={tab === "actions" ? "active" : ""} onClick={() => setTab("actions")}>{t("actionLedger")} <span>{actions.data?.actions.length ?? 0}</span></button></div>
      <div className="audit-table">{tab === "events" ? <><div className="audit-head"><span>{t("time")}</span><span>{t("severity")}</span><span>{t("type")}</span><span>{t("message")}</span></div>{events.data?.events.map((event) => <div className="audit-row" key={event.id}><time>{formatDateTime(event.createdAt)}</time><span className={cn("severity-tag", event.severity)}>{event.severity}</span><code>{event.type}</code><strong>{event.message}</strong></div>)}</> : <><div className="audit-head"><span>{t("time")}</span><span>{t("status")}</span><span>{t("action")}</span><span>{t("evidence")}</span></div>{actions.data?.actions.map((action) => <div className="audit-row" key={action.id}><time>{formatDateTime(action.created_at)}</time><span className={cn("severity-tag", action.status)}>{action.status}</span><code>{action.type}</code><strong>{action.amount ? `${tokenAmount(action.amount, 4)} tUSDFC` : "—"}{action.explorerUrl && <a href={action.explorerUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} /></a>}</strong></div>)}</>}</div>
      {tab === "events" && events.data?.events.length === 0 && <Empty text={t("emptyAudit")} />}{tab === "actions" && actions.data?.actions.length === 0 && <Empty text={t("noActions")} />}
    </section>
  </main>;
}

function SystemPage() {
  const { t } = useI18n();
  const system = useQuery({ queryKey: ["system"], queryFn: () => api<{ network: Json; database: Json; scheduler: Json; runtime: Json; contracts: Json }>("/system") });
  const data = system.data;
  return <main className="page"><PageHead eyebrow="CONTROL SURFACE / 06" title={t("systemTitle")} description={t("systemDescription")} />
    <div className="system-grid">
      <SystemBlock icon={<Zap />} title="NETWORK / RPC" rows={data ? [[t("network"), String(data.network.name)], [t("chainId"), String(data.network.chainId)], ["RPC", String(data.network.rpcUrl)]] : []} status="CALIBRATION ONLY" />
      <SystemBlock icon={<Database />} title="SQLITE / WAL" rows={data ? [["Path", String(data.database.path)], [t("journal"), String(data.database.wal).toUpperCase()], [t("health"), String(data.database.healthy)]] : []} status="90 DAY RETENTION" />
      <SystemBlock icon={<Activity />} title="SCHEDULER" rows={data ? [[t("running"), String(data.scheduler.running)], [t("scheduledWallets"), String(data.scheduler.scheduledWallets)], [t("locks"), String(data.scheduler.activeWalletLocks)]] : []} status="30S + JITTER" />
      <SystemBlock icon={<Bot />} title="RUNTIME" rows={data ? [["Node", String(data.runtime.node)], ["App", String(data.runtime.app)], ["Synapse SDK", String(data.runtime.synapseSdk)]] : []} status="SINGLE PROCESS" />
    </div>
    <section className="boundary-notice"><ShieldAlert size={22} /><div><h3>{t("guardBoundary")}</h3><p>{t("guardBoundaryDescription")}</p></div><a href="https://pay.filecoin.cloud/calibration" target="_blank" rel="noreferrer">{t("openExplorer")} <ExternalLink size={14} /></a></section>
  </main>;
}

function SystemBlock({ icon, title, rows, status }: { icon: ReactNode; title: string; rows: string[][]; status: string }) {
  return <section className="system-block"><div className="system-block-head">{icon}<span>{title}</span><i className="pulse-dot" /></div><div>{rows.map(([label, value]) => <p key={label}><span>{label}</span><strong title={value}>{value}</strong></p>)}</div><footer>{status}</footer></section>;
}

function GuidePage() {
  const { t } = useI18n();
  const steps: Array<[TranslationKey, TranslationKey, string?]> = [
    ["guideStepSetupTitle", "guideStepSetupBody", "npm run setup"],
    ["guideStepWalletTitle", "guideStepWalletBody", "CALIBRATION_WALLET_*_PRIVATE_KEY"],
    ["guideStepRunTitle", "guideStepRunBody", "npm run dev"],
    ["guideStepPolicyTitle", "guideStepPolicyBody"],
    ["guideStepAutomationTitle", "guideStepAutomationBody"],
  ];
  const operations: Array<{ icon: typeof WalletCards; title: TranslationKey; body: TranslationKey; action: TranslationKey; to: string }> = [
    { icon: WalletCards, title: "guideWalletOpsTitle", body: "guideWalletOpsBody", action: "guideWalletOpsAction", to: "/wallets" },
    { icon: SlidersHorizontal, title: "guidePolicyOpsTitle", body: "guidePolicyOpsBody", action: "guidePolicyOpsAction", to: "/policies" },
    { icon: Bell, title: "guideAlertOpsTitle", body: "guideAlertOpsBody", action: "guideAlertOpsAction", to: "/discord" },
    { icon: FileClock, title: "guideAuditOpsTitle", body: "guideAuditOpsBody", action: "guideAuditOpsAction", to: "/audit" },
  ];
  const boundaries: Array<[TranslationKey, TranslationKey, string]> = [
    ["guideDryRunTitle", "guideDryRunBody", "DRY-RUN"],
    ["guideCalibrationTitle", "guideCalibrationBody", "314159"],
    ["guideSecretsTitle", "guideSecretsBody", "ENV ONLY"],
    ["guideGuardTitle", "guideGuardBody", "FAIL-CLOSED"],
  ];

  return <main className="page guide-page">
    <PageHead eyebrow="GUIDE / 07" title={t("guideTitle")} description={t("guideDescription")} actions={<a className="button compact" href="https://docs.filecoin.cloud/core-concepts/filecoin-pay-overview/" target="_blank" rel="noreferrer">{t("guideOfficialDocs")}<ExternalLink size={14} /></a>} />

    <section className="guide-overview" aria-labelledby="guide-overview-title">
      <div className="guide-thesis">
        <span className="guide-signal"><i /> FILECOIN ONCHAIN CLOUD / CALIBRATION</span>
        <h2 id="guide-overview-title">{t("guideOverviewTitle")}</h2>
        <p>{t("guideOverviewBody")}</p>
        <div className="guide-capabilities">
          <span><Activity size={15} /><b>{t("guideCapabilityMonitor")}</b></span>
          <span><SlidersHorizontal size={15} /><b>{t("guideCapabilityPolicy")}</b></span>
          <span><Shield size={15} /><b>{t("guideCapabilityGuard")}</b></span>
        </div>
      </div>
      <div className="guide-circuit" role="img" aria-label={t("guideCircuitAria")}>
        <div className="guide-circuit-node"><span>01</span><strong>WALLET</strong><small>tUSDFC / tFIL</small></div>
        <i className="guide-bus" />
        <div className="guide-circuit-node relay"><span>02</span><strong>MONITOR</strong><small>30s + JITTER</small></div>
        <i className="guide-bus" />
        <div className="guide-circuit-node policy"><span>03</span><strong>POLICY</strong><small>JSON DSL</small></div>
        <i className="guide-bus" />
        <div className="guide-circuit-node safe"><span>04</span><strong>ACTION</strong><small>ALERT / TOP-UP / GUARD</small></div>
      </div>
    </section>

    <nav className="guide-index" aria-label={t("guideIndexAria")}>
      <a href="#quick-start"><Check size={14} />{t("guideQuickStart")}</a>
      <a href="#daily-operations"><Activity size={14} />{t("guideDailyOperations")}</a>
      <a href="#safety-boundaries"><ShieldAlert size={14} />{t("guideSafetyBoundaries")}</a>
      <a href="#guard-api"><KeyRound size={14} />GUARD API</a>
    </nav>

    <section className="guide-section" id="quick-start">
      <header><div><h2>{t("guideQuickStart")}</h2><p>{t("guideQuickStartBody")}</p></div><span>SETUP → MONITOR</span></header>
      <ol className="guide-steps">
        {steps.map(([title, body, code], index) => <li key={title}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{t(title)}</h3><p>{t(body)}</p>{code && <code>{code}</code>}</div></li>)}
      </ol>
    </section>

    <section className="guide-section" id="daily-operations">
      <header><div><h2>{t("guideDailyOperations")}</h2><p>{t("guideDailyOperationsBody")}</p></div><span>OBSERVE → DECIDE → VERIFY</span></header>
      <div className="guide-operations">
        {operations.map(({ icon: Icon, title, body, action, to }) => <article key={to}><Icon size={19} /><div><h3>{t(title)}</h3><p>{t(body)}</p></div><Link className="guide-text-link" to={to}>{t(action)}<ArrowRight size={14} /></Link></article>)}
      </div>
    </section>

    <section className="guide-section" id="safety-boundaries">
      <header><div><h2>{t("guideSafetyBoundaries")}</h2><p>{t("guideSafetyBoundariesBody")}</p></div><span>SAFETY CONTRACT</span></header>
      <div className="guide-boundaries">
        {boundaries.map(([title, body, state]) => <article key={state}><span>{state}</span><div><h3>{t(title)}</h3><p>{t(body)}</p></div></article>)}
      </div>
    </section>

    <section className="guide-api" id="guard-api">
      <div><div className="section-label"><Shield size={16} /> GUARD API <span>BEARER TOKEN</span></div><h2>{t("guideApiTitle")}</h2><p>{t("guideApiBody")}</p><div className="guide-resource-links"><a href="https://pay.filecoin.cloud/calibration" target="_blank" rel="noreferrer">{t("openExplorer")}<ExternalLink size={14} /></a><a href="https://docs.filecoin.cloud/core-concepts/filecoin-pay-overview/" target="_blank" rel="noreferrer">{t("guideOfficialDocs")}<ExternalLink size={14} /></a></div></div>
      <pre aria-label={t("guideApiExampleAria")}><code><span>GET</span> /api/v1/guard/wallets/:walletId{"\n"}<i>Authorization:</i> Bearer $GUARD_TOKEN{"\n\n"}{`{\n  "allowed": true,\n  "reason": null,\n  "observedAt": 1756000000000,\n  "expiresAt": 1756000090000,\n  "snapshotId": "..."\n}`}</code></pre>
    </section>
  </main>;
}

function Empty({ text }: { text: string }) { return <div className="empty"><CircleDollarSign size={26} /><p>{text}</p></div>; }
function PageLoader() { const { t } = useI18n(); return <main className="page"><div className="page-loader"><RefreshCcw className="spin" /><span>{t("syncing")}</span></div></main>; }

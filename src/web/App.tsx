import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import {
  Activity, AlertTriangle, ArrowRight, Bell, Bot, Check, ChevronRight, CircleDollarSign,
  Database, ExternalLink, FileClock, Gauge, KeyRound, LayoutDashboard, LockKeyhole,
  Menu, Play, Plus, Power, RefreshCcw, Save, Settings, Shield, ShieldAlert, SlidersHorizontal,
  Trash2, WalletCards, Waves, X, Zap,
} from "lucide-react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";

echarts.use([LineChart, GridComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);

function EChart({ option, style }: { option: echarts.EChartsCoreOption; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    chart.setOption(option);
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(ref.current);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [option]);
  return <div ref={ref} style={style} role="img" aria-label="Runway 趋势图" />;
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
type ActionRow = { id: string; wallet_id: string; type: string; status: string; amount: string | null; tx_hash: string | null; explorerUrl?: string | null; created_at: number };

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
function dateTime(value?: number | null) { return value ? new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(value) : "—"; }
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
  { to: "/", label: "总览", icon: LayoutDashboard },
  { to: "/wallets", label: "钱包", icon: WalletCards },
  { to: "/policies", label: "策略", icon: SlidersHorizontal },
  { to: "/discord", label: "Discord", icon: Bell },
  { to: "/audit", label: "审计", icon: FileClock },
  { to: "/system", label: "系统", icon: Settings },
];

export function App() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ authenticated: boolean }>("/auth/me"), retry: false });
  if (me.isLoading) return <BootScreen />;
  if (me.isError) return <Login onSuccess={() => void me.refetch()} />;
  return <Shell />;
}

function BootScreen() {
  return <main className="boot"><div className="boot-mark"><Zap /><span>F//BG</span></div><div className="scanline" /><p>正在建立 Calibration 控制回路…</p></main>;
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const login = useMutation({
    mutationFn: () => api("/auth/login", { method: "POST", body: JSON.stringify({ password }) }),
    onSuccess,
    onError: (value) => setError(value instanceof Error ? value.message : "登录失败"),
  });
  return <main className="login-shell">
    <section className="login-diagram" aria-label="产品说明">
      <div className="brand-lockup"><span className="brand-symbol">F//BG</span><span>FILECOIN BUDGET GUARD</span></div>
      <div className="login-line"><span className="node energized">WALLET</span><i /><span className="relay">POLICY</span><i /><span className="node">FILECOIN PAY</span></div>
      <h1>让存储预算<br /><em>自己守住边界。</em></h1>
      <p>Calibration 上的资金健康、Runway、告警、充值和 Guard 状态，收敛在一条可审计的控制回路里。</p>
      <ul><li>默认 Dry-run</li><li>JSON DSL</li><li>Fail-closed Guard</li></ul>
    </section>
    <form className="login-panel" onSubmit={(event) => { event.preventDefault(); login.mutate(); }}>
      <div className="panel-index">LOCAL ADMIN / 314159</div>
      <LockKeyhole size={32} />
      <h2>接入控制台</h2>
      <p>管理员会话仅保存在 HttpOnly Cookie 中。</p>
      <label><span>管理员密码</span><input autoFocus type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="npm run setup 生成" /></label>
      {error && <div className="form-error">{error}</div>}
      <button className="button primary" disabled={login.isPending}>{login.isPending ? "校验中…" : "连接本地控制面"}<ArrowRight size={16} /></button>
      <small>开发环境未运行 setup 时，可使用 admin 预览。</small>
    </form>
  </main>;
}

function Shell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logout = useMutation({ mutationFn: () => api("/auth/logout", { method: "POST" }), onSuccess: () => { queryClient.clear(); navigate("/"); window.location.reload(); } });
  return <div className="app-shell">
    <aside className={cn("control-rail", open && "open")}>
      <div className="rail-head"><div className="brand-symbol">F//BG</div><button className="icon-button rail-close" onClick={() => setOpen(false)} aria-label="关闭导航"><X /></button></div>
      <div className="network-badge"><span className="pulse-dot" /> CALIBRATION <b>314159</b></div>
      <nav>{navItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/"} onClick={() => setOpen(false)} className={({ isActive }) => cn(isActive && "active")}><Icon size={18} /><span>{label}</span><ChevronRight size={14} /></NavLink>)}</nav>
      <div className="rail-foot"><div><span>NODE</span><b>LOCAL</b></div><button onClick={() => logout.mutate()}><Power size={16} /> 退出</button></div>
    </aside>
    <div className="workspace">
      <header className="topline"><button className="icon-button menu-button" onClick={() => setOpen(true)} aria-label="打开导航"><Menu /></button><div><span>NETWORK</span><strong>Filecoin Calibration</strong></div><div className="topline-status"><span className="pulse-dot" /> 控制回路在线</div></header>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/wallets" element={<WalletsPage />} />
        <Route path="/policies" element={<PoliciesPage />} />
        <Route path="/discord" element={<DiscordPage />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="/system" element={<SystemPage />} />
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
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => api<{ summary: Json; wallets: Wallet[]; recentActions: ActionRow[]; recentEvents: AuditEvent[]; demoSeries: number[] | null }>("/dashboard"), refetchInterval: 30_000 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? dashboard.data?.wallets.find((wallet) => wallet.id === selectedId) : dashboard.data?.wallets[0];
  const detail = useQuery({ queryKey: ["wallet", selected?.id], queryFn: () => api<{ wallet: Wallet }>(`/wallets/${selected!.id}`), enabled: Boolean(selected?.id) });
  if (dashboard.isLoading) return <PageLoader />;
  const data = dashboard.data!;
  const summary = data.summary as { walletCount: number; abnormalWallets: number; totalFundsDisplay: string; monthlyRateDisplay: string; minimumRunwayDays: string | null };
  const wallet = detail.data?.wallet ?? selected;
  const demo = data.wallets.length === 0;
  const runway = wallet?.latestSnapshot?.runwayDays ?? "12.4";
  const trend = demo ? data.demoSeries! : [...(wallet?.snapshots ?? [])].reverse().map((snapshot) => snapshot.runwayInfinite ? null : Number(snapshot.runwayDays));
  return <main className="page dashboard-page">
    <PageHead eyebrow="CONTROL SURFACE / 01" title="预算保护单线图" description="从钱包资金到 Filecoin Pay 消耗，再到策略跳闸与 Guard 决策。" actions={<>
      {demo && <span className="demo-tag">SYNTHETIC DEMO DATA</span>}
      <select className="select-compact" value={wallet?.id ?? ""} onChange={(e) => setSelectedId(e.target.value)} disabled={demo}><option value="">{demo ? "演示钱包 ALPHA" : "选择钱包"}</option>{data.wallets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    </>} />
    <section className="summary-strip" aria-label="系统摘要">
      <Metric label="受控钱包" value={demo ? "02" : String(summary.walletCount).padStart(2, "0")} unit="WALLETS" />
      <Metric label="异常回路" value={demo ? "01" : String(summary.abnormalWallets).padStart(2, "0")} unit="TRIPPED" tone={(demo || summary.abnormalWallets) ? "danger" : "ok"} />
      <Metric label="Filecoin Pay 资金" value={demo ? "18.60" : summary.totalFundsDisplay} unit="tUSDFC" />
      <Metric label="月消耗率" value={demo ? "6.82" : summary.monthlyRateDisplay} unit="tUSDFC / MO" />
      <Metric label="最低 Runway" value={demo ? "12.4" : summary.minimumRunwayDays ?? "∞"} unit="DAYS" tone={Number(summary.minimumRunwayDays ?? 999) < 14 || demo ? "warning" : "ok"} />
    </section>
    <section className="power-board">
      <SingleLineDiagram wallet={wallet} demo={demo} />
      <div className="runway-instrument">
        <div className="instrument-label"><Gauge size={16} /> RUNWAY / 可用资金续航</div>
        <div className={cn("runway-value", Number(runway) < 7 && "critical")}>{runway === "infinite" ? "∞" : runway}<small>{runway === "infinite" ? "NO ACTIVE RATE" : "DAYS"}</small></div>
        <div className="runway-scale"><span>0</span><i style={{ width: `${Math.min(100, Math.max(2, Number(runway) / 45 * 100))}%` }} /><span>45</span></div>
        <p>{demo ? "Balanced Guardian 将在连续两次低于 30 天后准备补足，并在低于 3 天时使 Guard 跳闸。" : wallet?.activePolicyId ? "策略已接入此回路；所有动作会写入审计账本。" : "尚未绑定策略。监控继续运行，但不会产生策略动作。"}</p>
      </div>
    </section>
    <section className="dashboard-lower">
      <div className="trend-panel">
        <div className="section-label"><Waves size={16} /> RUNWAY TREND <span>最近采样</span></div>
        <EChart style={{ height: 250 }} option={trendOption(trend.length ? trend : [0])} />
      </div>
      <div className="event-feed">
        <div className="section-label"><Activity size={16} /> RECENT ACTIONS <span>策略与链上动作</span></div>
        {(demo ? demoEvents : data.recentEvents).slice(0, 5).map((event, index) => <EventLine key={String(event.id ?? index)} event={event as AuditEvent} />)}
        {!demo && data.recentEvents.length === 0 && <Empty text="等待第一次采样" />}
      </div>
    </section>
  </main>;
}

function Metric({ label, value, unit, tone }: { label: string; value: string; unit: string; tone?: string }) {
  return <div className={cn("metric", tone)}><span>{label}</span><strong>{value}</strong><small>{unit}</small></div>;
}

function SingleLineDiagram({ wallet, demo }: { wallet?: Wallet; demo: boolean }) {
  const blocked = demo || wallet?.guard.state === "blocked";
  const dry = demo || !wallet?.automationEnabled;
  const runway = wallet?.latestSnapshot?.runwayDays ?? "12.4";
  const debt = demo ? "0.82" : wallet?.latestSnapshot?.display.debt ?? "—";
  return <div className="single-line-wrap">
    <div className="diagram-legend"><span><i className="cyan" /> ENERGIZED</span><span><i className="amber" /> POLICY WATCH</span><span><i className="red" /> TRIPPED</span></div>
    <div className="mobile-circuit" aria-label="移动端钱包资金保护回路">
      <div className="mobile-node wallet-node"><span>01 / WALLET</span><strong>{demo ? "24.80" : wallet?.latestSnapshot?.display.walletUsdfc ?? "—"}</strong><small>tUSDFC</small></div>
      <div className="mobile-relay"><span>PERMIT</span><strong>{dry ? "DRY" : "LIVE"}</strong></div>
      <div className="mobile-node pay-node"><span>02 / FILECOIN PAY</span><strong>{demo ? "18.60" : wallet?.latestSnapshot?.display.funds ?? "—"}</strong><small>tUSDFC</small></div>
      <div className="mobile-node debt-node"><span>DEBT</span><strong>{debt}</strong><small>tUSDFC</small></div>
      <div className="mobile-node runway-node"><span>RUNWAY</span><strong>{runway === "infinite" ? "∞" : runway}</strong><small>{runway === "infinite" ? "NO RATE" : "DAYS"}</small></div>
      <div className={cn("mobile-guard", blocked && "blocked")}><span>GUARD API</span><strong>{blocked ? "BLOCKED" : "ALLOWED"}</strong></div>
    </div>
    <svg className="single-line" viewBox="0 0 900 300" role="img" aria-labelledby="diagram-title">
      <title id="diagram-title">钱包资金、Filecoin Pay、策略和 Guard 的单线控制图</title>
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

const demoEvents: Partial<AuditEvent>[] = [
  { id: "d1", severity: "critical", type: "guard.state_changed", message: "Guard blocked — Runway < 3d", createdAt: Date.now() - 56_000 },
  { id: "d2", severity: "warning", type: "topup.dry_run", message: "Would deposit 5.00 tUSDFC", createdAt: Date.now() - 62_000 },
  { id: "d3", severity: "info", type: "policy.evaluated", message: "Balanced Guardian evaluated", createdAt: Date.now() - 82_000 },
  { id: "d4", severity: "info", type: "snapshot.collected", message: "Account summary at epoch 2883912", createdAt: Date.now() - 92_000 },
];

function EventLine({ event }: { event: AuditEvent }) {
  return <div className="event-line"><i className={event.severity} /><div><strong>{event.message}</strong><span>{event.type}</span></div><time>{dateTime(event.createdAt)}</time></div>;
}

function WalletsPage() {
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
    <PageHead eyebrow="CONTROL SURFACE / 02" title="钱包回路" description="每个钱包独立采样、独立策略、独立串行交易锁。" actions={<button className="button primary" onClick={() => setEditing("new")}><Plus size={16} /> 添加钱包</button>} />
    <div className="split-layout wallets-layout">
      <section className="wallet-list relay-panel">
        <div className="section-label"><WalletCards size={16} /> CONTROLLED WALLETS <span>{wallets.data?.wallets.length ?? 0}</span></div>
        {wallets.data?.wallets.map((wallet, index) => <button key={wallet.id} className={cn("wallet-row", selected === wallet.id && "selected")} onClick={() => setSelectedId(wallet.id)}>
          <span className="row-index">{String(index + 1).padStart(2, "0")}</span><span className={cn("health-light", wallet.status, wallet.guard.state)} />
          <span><strong>{wallet.name}</strong><small>{short(wallet.address)}</small></span>
          <span className="row-runway">{wallet.latestSnapshot?.runwayDays ?? "—"}<small>DAYS</small></span><ChevronRight size={16} />
        </button>)}
        {wallets.data?.wallets.length === 0 && <Empty text="还没有钱包。添加 Calibration 地址开始采样。" />}
      </section>
      <section className="wallet-detail relay-panel">
        {detail.data?.wallet ? <>
          <div className="wallet-title"><div><span className="eyebrow">{short(detail.data.wallet.address)}</span><h2>{detail.data.wallet.name}</h2></div><div className="inline-actions"><button className="icon-button" onClick={() => refresh.mutate(detail.data!.wallet.id)} title="立即采样"><RefreshCcw size={17} className={refresh.isPending ? "spin" : ""} /></button><button className="icon-button" onClick={() => setEditing(detail.data!.wallet)} title="编辑"><Settings size={17} /></button><a className="icon-button" href={detail.data.wallet.explorerUrl} target="_blank" rel="noreferrer" title="Explorer"><ExternalLink size={17} /></a></div></div>
          <div className="mode-switch"><div><Bot size={18} /><span><strong>{detail.data.wallet.automationEnabled ? "LIVE AUTOMATION" : "DRY-RUN"}</strong><small>{detail.data.wallet.automationEnabled ? "允许签名 depositWithPermit" : "仅记录计划动作，不签名"}</small></span></div><button className={cn("toggle", detail.data.wallet.automationEnabled && "on")} onClick={() => { const enabled = !detail.data!.wallet.automationEnabled; if (!enabled || window.confirm("启用后策略可以签名真实 Calibration 充值交易。确认继续？")) toggleAutomation.mutate({ id: detail.data!.wallet.id, enabled }); }} aria-label="切换自动化"><i /></button></div>
          <div className="wallet-metrics">
            <Metric label="Filecoin Pay" value={detail.data.wallet.latestSnapshot?.display.funds ?? "—"} unit="tUSDFC" />
            <Metric label="Available" value={detail.data.wallet.latestSnapshot?.display.availableFunds ?? "—"} unit="tUSDFC" />
            <Metric label="Debt" value={detail.data.wallet.latestSnapshot?.display.debt ?? "—"} unit="tUSDFC" tone={BigInt(detail.data.wallet.latestSnapshot?.debt ?? "0") > 0n ? "danger" : "ok"} />
            <Metric label="Wallet gas" value={detail.data.wallet.latestSnapshot?.display.walletTfil ?? "—"} unit="tFIL" />
          </div>
          <div className="key-line"><KeyRound size={16} /><span>{detail.data.wallet.privateKey.reference ?? "未设置 private key env"}</span><b className={detail.data.wallet.privateKey.configured && detail.data.wallet.privateKey.matches ? "ok-text" : "warning-text"}>{detail.data.wallet.privateKey.configured ? detail.data.wallet.privateKey.matches ? "地址匹配" : "地址不匹配" : "未解析"}</b></div>
          <div className="section-label chart-label"><Activity size={16} /> RUNWAY HISTORY <span>90 DAY RAW SNAPSHOTS</span></div>
          <EChart style={{ height: 230 }} option={trendOption([...(detail.data.wallet.snapshots ?? [])].reverse().map((item) => item.runwayInfinite ? null : Number(item.runwayDays)))} />
          <div className="guard-line"><ShieldAlert size={18} /><div><span>GUARD STATE</span><strong className={detail.data.wallet.guard.state === "blocked" ? "danger-text" : "ok-text"}>{detail.data.wallet.guard.state.toUpperCase()}</strong></div><p>{detail.data.wallet.guard.reason ?? "策略允许新的存储请求"}</p></div>
          <button className="danger-link" onClick={() => { if (window.confirm(`删除 ${detail.data!.wallet.name} 及其全部快照和审计关联？`)) remove.mutate(detail.data!.wallet.id); }}><Trash2 size={15} /> 删除钱包</button>
        </> : <Empty text="选择一个钱包查看控制回路" />}
      </section>
    </div>
    {editing && <WalletDrawer wallet={editing === "new" ? undefined : editing} policies={policies.data?.policies ?? []} webhooks={webhooks.data?.webhooks ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void queryClient.invalidateQueries(); }} />}
  </main>;
}

function WalletDrawer({ wallet, policies, webhooks, onClose, onSaved }: { wallet?: Wallet; policies: Policy[]; webhooks: Webhook[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: wallet?.name ?? "", address: wallet?.address ?? "", privateKeyEnv: wallet?.privateKey.reference ?? "", pollIntervalSeconds: wallet?.pollIntervalSeconds ?? 30, gasReserveTfil: wallet?.gasReserveTfil ?? "0.05", activePolicyId: wallet?.activePolicyId ?? "", webhookId: wallet?.webhookId ?? "" });
  const [error, setError] = useState("");
  const save = useMutation({ mutationFn: () => api(wallet ? `/wallets/${wallet.id}` : "/wallets", { method: wallet ? "PATCH" : "POST", body: JSON.stringify({ ...form, privateKeyEnv: form.privateKeyEnv || null, activePolicyId: form.activePolicyId || null, webhookId: form.webhookId || null }) }), onSuccess: onSaved, onError: (value) => setError(value instanceof Error ? value.message : "保存失败") });
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: event.target.type === "number" ? Number(event.target.value) : event.target.value }) });
  return <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form className="config-drawer" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
    <div className="drawer-head"><div><span className="eyebrow">WALLET CONFIG</span><h2>{wallet ? "编辑钱包回路" : "接入 Calibration 钱包"}</h2></div><button type="button" className="icon-button" onClick={onClose}><X /></button></div>
    <label><span>名称</span><input required {...field("name")} placeholder="Alpha Storage Treasury" /></label>
    <label><span>预期地址</span><input required disabled={Boolean(wallet)} {...field("address")} placeholder="0x…" /><small>仅 EVM 地址；链固定为 314159。</small></label>
    <label><span>私钥环境变量引用</span><input {...field("privateKeyEnv")} placeholder="CALIBRATION_WALLET_ALPHA_PRIVATE_KEY" /><small>数据库只保存此名称。新钱包始终从 Dry-run 开始。</small></label>
    <div className="field-grid"><label><span>采样间隔 / 秒</span><input type="number" min="10" {...field("pollIntervalSeconds")} /></label><label><span>tFIL gas 保留额</span><input {...field("gasReserveTfil")} /></label></div>
    <label><span>激活策略</span><select {...field("activePolicyId")}><option value="">暂不绑定</option>{policies.map((policy) => <option key={policy.id} value={policy.id}>{policy.name} · v{policy.currentVersion}</option>)}</select></label>
    <label><span>Discord 目标</span><select {...field("webhookId")}><option value="">不告警</option>{webhooks.map((webhook) => <option key={webhook.id} value={webhook.id}>{webhook.name}{webhook.secret.configured ? " · READY" : " · MISSING"}</option>)}</select></label>
    {error && <div className="form-error">{error}</div>}
    <div className="drawer-actions"><button type="button" className="button" onClick={onClose}>取消</button><button className="button primary" disabled={save.isPending}><Save size={16} /> {save.isPending ? "保存中…" : "保存配置"}</button></div>
  </form></div>;
}

function PoliciesPage() {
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
  const save = useMutation({ mutationFn: () => { const definition = JSON.parse(editor) as PolicyDefinition; return selected ? api<{ policy: Policy }>(`/policies/${selected.id}`, { method: "PUT", body: JSON.stringify({ name, definition }) }) : api<{ policy: Policy }>("/policies", { method: "POST", body: JSON.stringify({ name, definition }) }); }, onSuccess: ({ policy }) => { void queryClient.invalidateQueries({ queryKey: ["policies"] }); choose(policy); }, onError: (error) => window.alert(error instanceof Error ? error.message : "策略校验失败") });
  const simulate = useMutation({ mutationFn: ({ policyId, walletId }: { policyId: string; walletId: string }) => api<Json>(`/policies/${policyId}/simulate`, { method: "POST", body: JSON.stringify({ walletId }) }), onSuccess: setSimulation, onError: (error) => window.alert(error instanceof Error ? error.message : "模拟失败") });
  const visualDefinition = useMemo(() => { try { return JSON.parse(editor) as PolicyDefinition; } catch { return selected?.definition; } }, [editor, selected]);
  return <main className="page">
    <PageHead eyebrow="CONTROL SURFACE / 03" title="保护继电器策略" description="可验证 JSON DSL；不执行任意 JavaScript。每次修改都会保留版本。" actions={<button className="button" onClick={() => { setSelectedId(null); setName("自定义策略"); setEditor(JSON.stringify(templatesQuery.data?.templates[0]?.policy ?? { version: 1, rules: [] }, null, 2)); }}><Plus size={16} /> 新建策略</button>} />
    <section className="template-bank">
      <div className="section-label"><Shield size={16} /> TEMPLATE BANK <span>复制后可修改</span></div>
      <div className="template-grid">{templatesQuery.data?.templates.map((template, index) => <article className="template-strip" key={template.id}><div className="template-number">T{index + 1}</div><div><h3>{template.name}</h3><p>{template.description}</p><div className="template-meta"><span>{template.policy.rules.length} RULES</span><span>{template.policy.rules.flatMap((rule) => rule.actions).length} ACTIONS</span></div></div><button className="button compact" onClick={() => copy.mutate(template.id)}>复制 <ArrowRight size={14} /></button></article>)}</div>
    </section>
    <div className="policy-workbench">
      <aside className="policy-index relay-panel"><div className="section-label">POLICY VERSIONS <span>{policiesQuery.data?.policies.length ?? 0}</span></div>{policiesQuery.data?.policies.map((policy) => <button key={policy.id} className={cn((selected?.id === policy.id) && "selected")} onClick={() => choose(policy)}><span><strong>{policy.name}</strong><small>{policy.sourceTemplate ?? "CUSTOM"}</small></span><b>v{policy.currentVersion}</b></button>)}{policiesQuery.data?.policies.length === 0 && <Empty text="从模板复制，或新建自定义策略。" />}</aside>
      <section className="policy-editor relay-panel">
        {editor || selected ? <>
          <div className="editor-toolbar"><label><span>策略名称</span><input value={name || selected?.name || ""} onChange={(e) => setName(e.target.value)} /></label><div><select id="simulate-wallet"><option value="">选择钱包模拟</option>{walletsQuery.data?.wallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select><button className="button" disabled={!selected} onClick={() => { const walletId = (document.getElementById("simulate-wallet") as HTMLSelectElement).value; if (selected && walletId) simulate.mutate({ policyId: selected.id, walletId }); }}><Play size={15} /> 模拟</button><button className="button primary" onClick={() => save.mutate()}><Save size={15} /> 保存版本</button></div></div>
          <div className="editor-split"><div className="visual-policy"><div className="section-label">VISUAL LOGIC <span>嵌套 all / any</span></div>{visualDefinition?.rules.map((rule) => <RuleVisual key={rule.id} rule={rule} />)}</div><label className="json-editor"><span>JSON DSL / 精确编辑</span><textarea spellCheck={false} value={editor || JSON.stringify(selected?.definition, null, 2)} onChange={(e) => setEditor(e.target.value)} /></label></div>
          {simulation && <div className="simulation-result"><div className="section-label"><Play size={14} /> SIMULATION RESULT</div><pre>{JSON.stringify(simulation, null, 2)}</pre></div>}
        </> : <Empty text="选择策略查看规则，或创建一份策略。" />}
      </section>
    </div>
  </main>;
}

function RuleVisual({ rule }: { rule: PolicyRule }) {
  return <div className="rule-visual"><div className="rule-head"><span>P{rule.priority}</span><strong>{rule.name ?? rule.id}</strong><small>{rule.consecutiveSamples} samples · {rule.cooldownSeconds}s cooldown</small></div><ConditionVisual group={rule.when} /><div className="action-bus">{rule.actions.map((action, index) => <span key={`${action.type}-${index}`}><Zap size={12} />{action.type}{action.type === "guard.setState" ? `(${String(action.state)})` : ""}</span>)}</div>{rule.recoverWhen && <div className="recovery-line"><Check size={13} /> RECOVER <ConditionVisual group={rule.recoverWhen} compact /></div>}</div>;
}

function ConditionVisual({ group, compact }: { group: ConditionGroup; compact?: boolean }) {
  const mode = group.all ? "ALL" : "ANY";
  const items = group.all ?? group.any ?? [];
  return <div className={cn("condition-group", compact && "compact")}><b>{mode}</b><div>{items.map((item, index) => "metric" in item ? <span className="condition" key={index}><code>{item.metric}</code><i>{item.op}</i><strong>{item.value}</strong></span> : <ConditionVisual group={item} key={index} compact={compact} />)}</div></div>;
}

function DiscordPage() {
  const queryClient = useQueryClient();
  const webhooks = useQuery({ queryKey: ["webhooks"], queryFn: () => api<{ webhooks: Webhook[] }>("/webhooks") });
  const wallets = useQuery({ queryKey: ["wallets"], queryFn: () => api<{ wallets: Wallet[] }>("/wallets") });
  const [form, setForm] = useState({ name: "", secretEnv: "", enabled: true });
  const [message, setMessage] = useState("");
  const create = useMutation({ mutationFn: () => api("/webhooks", { method: "POST", body: JSON.stringify(form) }), onSuccess: () => { setForm({ name: "", secretEnv: "", enabled: true }); void queryClient.invalidateQueries({ queryKey: ["webhooks"] }); } });
  const remove = useMutation({ mutationFn: (id: string) => api(`/webhooks/${id}`, { method: "DELETE" }), onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["webhooks"] }) });
  const test = useMutation({ mutationFn: (id: string) => api(`/webhooks/${id}/test`, { method: "POST", body: JSON.stringify({ walletId: wallets.data?.wallets[0]?.id }) }), onSuccess: () => setMessage("测试消息已发送"), onError: (error) => setMessage(error instanceof Error ? error.message : "发送失败") });
  return <main className="page">
    <PageHead eyebrow="CONTROL SURFACE / 04" title="Discord 告警端子" description="Webhook URL 只存在环境变量中；控制台仅保存引用名与解析状态。" />
    <div className="split-layout webhook-layout"><section className="relay-panel webhook-list"><div className="section-label"><Bell size={16} /> ALERT TARGETS</div>{webhooks.data?.webhooks.map((webhook) => <div className="webhook-row" key={webhook.id}><span className={cn("terminal-status", webhook.secret.configured && "ready")} /><div><strong>{webhook.name}</strong><code>{webhook.secret.reference}</code></div><b>{webhook.secret.configured ? "RESOLVED" : "MISSING"}</b><button className="button compact" onClick={() => test.mutate(webhook.id)}>测试</button><button className="icon-button" onClick={() => remove.mutate(webhook.id)}><Trash2 size={15} /></button></div>)}{webhooks.data?.webhooks.length === 0 && <Empty text="尚未接入 Discord 告警端子" />}{message && <div className="inline-message">{message}</div>}</section>
      <form className="relay-panel webhook-form" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}><div className="section-label"><Plus size={16} /> NEW TARGET</div><label><span>目标名称</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Budget Critical" /></label><label><span>Webhook 环境变量引用</span><input required value={form.secretEnv} onChange={(e) => setForm({ ...form, secretEnv: e.target.value.toUpperCase() })} placeholder="DISCORD_BUDGET_ALERTS_WEBHOOK" /></label><div className="secret-warning"><KeyRound size={16} /><p>API 不会返回 Webhook URL。修改环境变量后重启服务即可解析。</p></div><button className="button primary"><Plus size={15} /> 添加端子</button></form></div>
  </main>;
}

function AuditPage() {
  const [tab, setTab] = useState<"events" | "actions">("events");
  const events = useQuery({ queryKey: ["events"], queryFn: () => api<{ events: AuditEvent[] }>("/events?limit=200"), refetchInterval: 30_000 });
  const actions = useQuery({ queryKey: ["actions"], queryFn: () => api<{ actions: ActionRow[] }>("/actions?limit=200"), refetchInterval: 30_000 });
  return <main className="page"><PageHead eyebrow="CONTROL SURFACE / 05" title="不可变更的行动证据" description="采样异常、策略评估、Dry-run、链上交易、告警和 Guard 变化按时间排序。" />
    <section className="relay-panel audit-panel"><div className="audit-tabs"><button className={tab === "events" ? "active" : ""} onClick={() => setTab("events")}>EVENT LEDGER <span>{events.data?.events.length ?? 0}</span></button><button className={tab === "actions" ? "active" : ""} onClick={() => setTab("actions")}>ACTION LEDGER <span>{actions.data?.actions.length ?? 0}</span></button></div>
      <div className="audit-table">{tab === "events" ? <><div className="audit-head"><span>TIME</span><span>SEVERITY</span><span>TYPE</span><span>MESSAGE</span></div>{events.data?.events.map((event) => <div className="audit-row" key={event.id}><time>{dateTime(event.createdAt)}</time><span className={cn("severity-tag", event.severity)}>{event.severity}</span><code>{event.type}</code><strong>{event.message}</strong></div>)}</> : <><div className="audit-head"><span>TIME</span><span>STATUS</span><span>ACTION</span><span>EVIDENCE</span></div>{actions.data?.actions.map((action) => <div className="audit-row" key={action.id}><time>{dateTime(action.created_at)}</time><span className={cn("severity-tag", action.status)}>{action.status}</span><code>{action.type}</code><strong>{action.amount ? `${tokenAmount(action.amount, 4)} tUSDFC` : "—"}{action.explorerUrl && <a href={action.explorerUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} /></a>}</strong></div>)}</>}</div>
      {tab === "events" && events.data?.events.length === 0 && <Empty text="审计账本为空" />}{tab === "actions" && actions.data?.actions.length === 0 && <Empty text="尚未执行策略动作" />}
    </section>
  </main>;
}

function SystemPage() {
  const system = useQuery({ queryKey: ["system"], queryFn: () => api<{ network: Json; database: Json; scheduler: Json; runtime: Json; contracts: Json }>("/system") });
  const data = system.data;
  return <main className="page"><PageHead eyebrow="CONTROL SURFACE / 06" title="系统与协议边界" description="本地进程、数据库、调度器和 Calibration 依赖的实时状态。" />
    <div className="system-grid">
      <SystemBlock icon={<Zap />} title="NETWORK / RPC" rows={data ? [["Network", String(data.network.name)], ["Chain ID", String(data.network.chainId)], ["RPC", String(data.network.rpcUrl)]] : []} status="CALIBRATION ONLY" />
      <SystemBlock icon={<Database />} title="SQLITE / WAL" rows={data ? [["Path", String(data.database.path)], ["Journal", String(data.database.wal).toUpperCase()], ["Health", String(data.database.healthy)]] : []} status="90 DAY RETENTION" />
      <SystemBlock icon={<Activity />} title="SCHEDULER" rows={data ? [["Running", String(data.scheduler.running)], ["Wallets", String(data.scheduler.scheduledWallets)], ["Locks", String(data.scheduler.activeWalletLocks)]] : []} status="30S + JITTER" />
      <SystemBlock icon={<Bot />} title="RUNTIME" rows={data ? [["Node", String(data.runtime.node)], ["App", String(data.runtime.app)], ["Synapse SDK", String(data.runtime.synapseSdk)]] : []} status="SINGLE PROCESS" />
    </div>
    <section className="boundary-notice"><ShieldAlert size={22} /><div><h3>Guard 是协作式边界</h3><p>Guard API 只能约束主动查询它的存储应用。其他持有同一私钥的系统仍可直接发起链上操作。v1 不提供提现、Rail 终止、主动结算或 Operator allowance 修改。</p></div><a href="https://pay.filecoin.cloud/calibration" target="_blank" rel="noreferrer">打开 Filecoin Pay Explorer <ExternalLink size={14} /></a></section>
  </main>;
}

function SystemBlock({ icon, title, rows, status }: { icon: ReactNode; title: string; rows: string[][]; status: string }) {
  return <section className="system-block"><div className="system-block-head">{icon}<span>{title}</span><i className="pulse-dot" /></div><div>{rows.map(([label, value]) => <p key={label}><span>{label}</span><strong title={value}>{value}</strong></p>)}</div><footer>{status}</footer></section>;
}

function Empty({ text }: { text: string }) { return <div className="empty"><CircleDollarSign size={26} /><p>{text}</p></div>; }
function PageLoader() { return <main className="page"><div className="page-loader"><RefreshCcw className="spin" /><span>同步控制回路…</span></div></main>; }

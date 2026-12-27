// 控制台根组件：负责登录鉴权状态、左侧分组导航与移动端抽屉、URL Hash 路由同步、WebSocket 实时流与全局红/橙色告警提示。
// 严格遵循架构约束：前端仅展示后端 API 与 Haskell 引擎下发的状态，绝不在前端推断硬件健康。
import { useCallback, useEffect, useState } from "react";
import { SCHEMA_VERSION } from "@lhm/protocol/types";
import { api, type AlertRow, type AnalysisRow, type UserInfo } from "./lib/api.ts";
import { formatLocalTime, formatReadingValue } from "./lib/format.ts";
import { LanguageSwitcher, useI18n } from "./lib/i18n.tsx";
import { ThemeSwitcher } from "./lib/theme.tsx";
import { useRealtimeStream } from "./lib/ws.ts";
import { LoadingState, WsStatusBanner } from "./components/States.tsx";
import { AlertsPage } from "./pages/AlertsPage.tsx";
import { AnalysisPage } from "./pages/AnalysisPage.tsx";
import { ConfigPage } from "./pages/ConfigPage.tsx";
import { CoveragePage } from "./pages/CoveragePage.tsx";
import { DevicesPage } from "./pages/DevicesPage.tsx";
import { DiagnosticsPage } from "./pages/DiagnosticsPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { OverviewPage } from "./pages/OverviewPage.tsx";
import { SensorCategoryPage } from "./pages/SensorCategoryPage.tsx";
import { StoragePage } from "./pages/StoragePage.tsx";
import { TemperatureHistoryPage } from "./pages/TemperatureHistoryPage.tsx";

export { formatReadingValue };

export type PageKey =
  | "overview"
  | "cpu"
  | "gpu"
  | "motherboard"
  | "memory"
  | "storage"
  | "nvme"
  | "temp-history"
  | "fans-voltage"
  | "network"
  | "alerts"
  | "analysis"
  | "devices"
  | "coverage"
  | "diagnostics"
  | "config";

export interface NavGroup {
  groupKey: string;
  items: PageKey[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    groupKey: "navGroup.core",
    items: ["overview", "cpu", "gpu", "motherboard", "memory", "fans-voltage", "network"],
  },
  {
    groupKey: "navGroup.storage",
    items: ["storage", "nvme", "temp-history"],
  },
  {
    groupKey: "navGroup.analysis",
    items: ["alerts", "analysis", "diagnostics", "coverage"],
  },
  {
    groupKey: "navGroup.system",
    items: ["devices", "config"],
  },
];

const ALL_PAGE_KEYS = new Set<PageKey>(NAV_GROUPS.flatMap((g) => g.items));

export function isValidPageKey(value: string | null | undefined): value is PageKey {
  return typeof value === "string" && ALL_PAGE_KEYS.has(value as PageKey);
}

/** 从 URL Hash（如 #storage）解析当前视图，非法或缺失时安全回退到 overview */
export function parsePageFromHash(hash: string | undefined): PageKey {
  if (!hash) return "overview";
  const cleaned = hash.replace(/^#\/?/, "").trim();
  return isValidPageKey(cleaned) ? cleaned : "overview";
}

function NavIcon({ pageKey }: { pageKey: PageKey }) {
  // 统一 1.75px 描边的轻量内联矢量图标，零外部依赖且自动跟随主题色
  const paths: Record<PageKey, string> = {
    overview: "M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zm10-10h8V3h-8v8z",
    cpu: "M9 3v2m6-2v2M9 19v2m6-2v2M3 9h2m-2 6h2m14-6h2m-2 6h2M7 7h10v10H7V7z",
    gpu: "M4 7h16v10H4V7zm4 3h2m4 0h2m-8 4h8",
    motherboard: "M4 4h16v16H4V4zm4 4h4v4H8V8zm6 0h2v2h-2V8zm0 6h2v2h-2v-2z",
    memory: "M3 8h18v8H3V8zm4 0v8m5-8v8m5-8v8",
    storage: "M4 6h16v5H4V6zm0 7h16v5H4v-5zm3-4h.01M7 16h.01",
    nvme: "M3 9h18v6H3V9zm4 3h2m4 0h4",
    "temp-history": "M4 19h16M5 15l4-5 4 3 6-7",
    "fans-voltage": "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
    network: "M4 12h16M8 8l-4 4 4 4m8-8l4 4-4 4",
    alerts: "M12 3L2 20h20L12 3zm0 7v4m0 3h.01",
    analysis: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm-3-9l2 2 4-4",
    devices: "M4 6h7v5H4V6zm9 0h7v5h-7V6zM4 13h7v5H4v-5zm9 0h7v5h-7v-5z",
    coverage: "M4 6h16M4 12h12M4 18h8",
    diagnostics: "M5 5h14v14H5V5zm3 4l3 3-3 3m5 0h3",
    config: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0-5v2m0 14v2M3 12h2m14 0h2",
  };

  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[pageKey]} />
    </svg>
  );
}

/** 全局顶部红/橙色健康与告警横幅（仅按后端返回结果渲染，供任意页面实时可见） */
export function GlobalAlertBanner({
  alerts,
  analysis,
  onNavigate,
}: {
  alerts: AlertRow[];
  analysis: AnalysisRow[];
  onNavigate: (page: PageKey) => void;
}) {
  const { t } = useI18n();
  const firingAlerts = alerts.filter((a) => a.status === "firing");
  const criticalDevices = analysis.filter((r) => r.severity === "critical");
  const warningDevices = analysis.filter((r) => r.severity === "warning");

  if (firingAlerts.length === 0 && criticalDevices.length === 0 && warningDevices.length === 0) {
    return null;
  }

  const isCritical = firingAlerts.length > 0 || criticalDevices.length > 0;
  const parts: string[] = [];
  if (firingAlerts.length > 0) {
    parts.push(`${firingAlerts.length} ${t("shell.globalAlertFiringCount")}`);
  }
  if (criticalDevices.length > 0) {
    parts.push(`${criticalDevices.length} ${t("shell.globalAlertCritDevCount")}`);
  }
  if (warningDevices.length > 0) {
    parts.push(`${warningDevices.length} ${t("shell.globalAlertWarnDevCount")}`);
  }

  return (
    <div
      className={`banner ${isCritical ? "banner-err" : "banner-warn"} alert-banner-global`}
      role="alert"
    >
      <div>
        {isCritical && <span className="pulse-dot" aria-hidden="true" />}
        <strong>
          {isCritical ? t("shell.globalAlertCritical") : t("shell.globalAlertWarning")}
        </strong>
        <span>{parts.join(" · ")}</span>
        {firingAlerts[0] && (
          <span className="mono" style={{ marginLeft: 10 }}>
            [{firingAlerts[0].device_id}] {firingAlerts[0].summary}
          </span>
        )}
      </div>
      <div className="row">
        {firingAlerts.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigate("alerts")}
          >
            {t("shell.viewAlerts")}
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onNavigate("analysis")}
        >
          {t("shell.viewAnalysis")}
        </button>
      </div>
    </div>
  );
}

export function App() {
  const { locale, t } = useI18n();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [page, setPageState] = useState<PageKey>(() =>
    typeof window !== "undefined" ? parsePageFromHash(window.location.hash) : "overview",
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisRow[]>([]);

  const navigate = useCallback((next: PageKey) => {
    setPageState(next);
    setDrawerOpen(false);
    if (typeof window !== "undefined") {
      const targetHash = `#${next}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, "", targetHash);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onHashChange = () => {
      if (window.location.hash === "#main-content") return;
      setPageState(parsePageFromHash(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("popstate", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("popstate", onHashChange);
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  useEffect(() => {
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  const stream = useRealtimeStream(user !== null);

  // 定期拉取告警与最新 Haskell 分析摘要（每 5 分钟），用于全局红色横幅与侧边栏计数角标
  const refreshGlobalStatus = useCallback(() => {
    if (!user) return;
    Promise.all([
      api.alerts().catch((err) => {
        console.warn("[lhm-web] refresh alerts failed:", err);
        return null;
      }),
      api.analysis().catch((err) => {
        console.warn("[lhm-web] refresh analysis failed:", err);
        return null;
      }),
    ]).then(([aRes, anRes]) => {
      if (aRes) setAlerts(aRes.alerts);
      if (anRes) setAnalysis(anRes.results);
    });
  }, [user]);

  useEffect(() => {
    if (!user) {
      setAlerts([]);
      setAnalysis([]);
      return;
    }
    refreshGlobalStatus();
    // 超低开销：每 5 分钟轻量刷新一次全局告警与分析摘要（不频繁轮询 API）
    const timer = window.setInterval(refreshGlobalStatus, 300_000);
    return () => window.clearInterval(timer);
  }, [user, refreshGlobalStatus]);

  if (checkingAuth) {
    return (
      <div className="auth-shell">
        <LoadingState message={t("shell.checkingAuth")} />
      </div>
    );
  }

  if (!user) {
    return <LoginPage onAuthenticated={setUser} />;
  }

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
  };

  const firingCount = alerts.filter((a) => a.status === "firing").length;
  const unhealthyCount = analysis.filter(
    (r) => r.severity === "critical" || r.severity === "warning",
  ).length;
  const hasCritical = analysis.some((r) => r.severity === "critical");

  return (
    <div className="layout">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        {t("shell.skipToContent")}
      </a>

      {drawerOpen && (
        <div
          className="drawer-backdrop"
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      <aside className={`sidebar ${drawerOpen ? "drawer-open" : ""}`}>
        <div className="sidebar-header">
          <div className="brand">
            <img
              src="/favicon.svg"
              alt=""
              aria-hidden="true"
              className="brand-mark"
              width={28}
              height={28}
            />
            <div>
              <div>Linux Hardware Monitor</div>
              <div className="brand-sub">Protocol v{SCHEMA_VERSION}</div>
            </div>
          </div>
          <button
            type="button"
            className="drawer-close-btn"
            aria-label={t("shell.closeMenu")}
            onClick={() => setDrawerOpen(false)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="nav-groups" aria-label={t("shell.navAria")}>
          {NAV_GROUPS.map((group) => (
            <div key={group.groupKey} className="nav-group">
              <div className="nav-group-label">{t(group.groupKey)}</div>
              <ul className="nav-list">
                {group.items.map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      className={`nav-btn ${page === key ? "active" : ""}`}
                      aria-current={page === key ? "page" : undefined}
                      onClick={() => navigate(key)}
                    >
                      <span className="nav-btn-main">
                        <NavIcon pageKey={key} />
                        <span>{t(`nav.${key}`)}</span>
                      </span>
                      {key === "alerts" && firingCount > 0 && (
                        <span className="nav-badge-err">{firingCount}</span>
                      )}
                      {key === "analysis" && unhealthyCount > 0 && (
                        <span className={hasCritical ? "nav-badge-err" : "nav-badge-warn"}>
                          {unhealthyCount}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="row">
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={t("shell.openMenu")}
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <WsStatusBanner state={stream.connectionState} />
            {stream.lastMessageAt && (
              <span className="text-sm text-muted">
                {t("shell.lastPush")}
                {formatLocalTime(stream.lastMessageAt, locale)}
              </span>
            )}
          </div>
          <div className="row">
            <ThemeSwitcher />
            <LanguageSwitcher />
            <span className="mono text-muted topbar-user-meta">
              {user.username} ({user.role})
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
              {t("shell.logout")}
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="content">
          <GlobalAlertBanner alerts={alerts} analysis={analysis} onNavigate={navigate} />

          {page === "overview" && (
            <OverviewPage
              canGlobalCheck={user.role === "admin"}
              onCheckComplete={refreshGlobalStatus}
            />
          )}
          {page === "cpu" && (
            <SensorCategoryPage
              categoryKey="cpu"
              title={t("nav.cpu")}
              deviceTypes={["cpu"]}
              emptyDescription={t("empty.cpu")}
              liveReadings={stream.latestBySensor}
            />
          )}
          {page === "gpu" && (
            <SensorCategoryPage
              categoryKey="gpu"
              title={t("nav.gpu")}
              deviceTypes={["gpu"]}
              emptyDescription={t("empty.gpu")}
              liveReadings={stream.latestBySensor}
            />
          )}
          {page === "motherboard" && (
            <SensorCategoryPage
              categoryKey="motherboard"
              title={t("nav.motherboard")}
              deviceTypes={["motherboard", "system"]}
              emptyDescription={t("empty.motherboard")}
              liveReadings={stream.latestBySensor}
            />
          )}
          {page === "memory" && (
            <SensorCategoryPage
              categoryKey="memory"
              title={t("nav.memory")}
              deviceTypes={["memory"]}
              emptyDescription={t("empty.memory")}
              liveReadings={stream.latestBySensor}
            />
          )}
          {page === "storage" && <StoragePage nvmeOnly={false} />}
          {page === "nvme" && <StoragePage nvmeOnly={true} />}
          {page === "temp-history" && <TemperatureHistoryPage />}
          {page === "fans-voltage" && (
            <SensorCategoryPage
              categoryKey="fans-voltage"
              title={t("nav.fans-voltage")}
              sensorTypes={["fan_speed", "voltage", "power", "current"]}
              emptyDescription={t("empty.fansVoltage")}
              liveReadings={stream.latestBySensor}
            />
          )}
          {page === "network" && (
            <SensorCategoryPage
              categoryKey="network"
              title={t("nav.network")}
              deviceTypes={["network"]}
              emptyDescription={t("empty.network")}
              liveReadings={stream.latestBySensor}
            />
          )}
          {page === "alerts" && <AlertsPage user={user} />}
          {page === "analysis" && <AnalysisPage user={user} />}
          {page === "devices" && <DevicesPage />}
          {page === "coverage" && <CoveragePage />}
          {page === "diagnostics" && <DiagnosticsPage />}
          {page === "config" && <ConfigPage user={user} />}
        </main>
      </div>
    </div>
  );
}

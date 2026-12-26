/**
 * Elysia 应用装配与依赖注入容器：
 * 统一挂载健康检查、认证与用户管理、遥测与 WebSocket、健康分析与告警、阶段 6 导出与 Webhook 路由，
 * 并统一封装 404/500 标准响应信封。
 */
import { Elysia } from "elysia";
import { AuthService } from "./auth/service.ts";
import { loadConfig, type ApiConfig } from "./config/env.ts";
import { IpcProcessor } from "./ipc/processor.ts";
import { errorResponse } from "./middleware/envelope.ts";
import { AggregationRepository } from "./repositories/aggregationRepo.ts";
import { AlertRepository } from "./repositories/alertRepo.ts";
import { AuthRepository } from "./repositories/authRepo.ts";
import { openDatabase, type DatabaseHandle } from "./repositories/db.ts";
import { TelemetryRepository } from "./repositories/telemetryRepo.ts";
import { createAlertRoutes } from "./routes/alerts.ts";
import { createAuthRoutes } from "./routes/auth.ts";
import { createExtensionRoutes } from "./routes/extensions.ts";
import { healthRoute } from "./routes/health.ts";
import { createTelemetryRoutes } from "./routes/telemetry.ts";
import { HealthAnalysisService } from "./services/healthClient.ts";
import { AlertNotifier } from "./services/notifier.ts";
import { RealtimeHub } from "./websocket/hub.ts";

export interface AppRuntime {
  app: ReturnType<typeof buildElysiaApp>;
  config: ApiConfig;
  dbHandle: DatabaseHandle;
  telemetryRepo: TelemetryRepository;
  aggregationRepo: AggregationRepository;
  alertRepo: AlertRepository;
  authRepo: AuthRepository;
  authService: AuthService;
  healthService: HealthAnalysisService;
  notifier: AlertNotifier;
  ipcProcessor: IpcProcessor;
  hub: RealtimeHub;
  setOnManualCheckComplete: (cb: (() => void) | null) => void;
  close: () => void;
}

function buildElysiaApp(deps: {
  config: ApiConfig;
  authService: AuthService;
  authRepo: AuthRepository;
  aggregationRepo: AggregationRepository;
  alertRepo: AlertRepository;
  healthService: HealthAnalysisService;
  notifier: AlertNotifier;
  telemetryRepo: TelemetryRepository;
  hub: RealtimeHub;
  onManualCheckComplete: () => void;
}) {
  return new Elysia()
    .onError(({ code, error, set }) => {
      if (code === "NOT_FOUND") {
        set.status = 404;
        return errorResponse("NOT_FOUND", "Endpoint not found");
      }
      set.status = 500;
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          component: "lhm-api-http",
          level: "ERROR",
          code,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      return errorResponse("INTERNAL_ERROR", "Internal server error");
    })
    .use(healthRoute)
    .use(createAuthRoutes(deps.authService, deps.authRepo))
    .use(createTelemetryRoutes(deps))
    .use(createAlertRoutes(deps))
    .use(createExtensionRoutes(deps));
}

export function createAppRuntime(overrides?: Partial<ApiConfig>): AppRuntime {
  const config: ApiConfig = { ...loadConfig(), ...overrides };
  const dbHandle = openDatabase(config.dbPath);
  const telemetryRepo = new TelemetryRepository(dbHandle);
  const aggregationRepo = new AggregationRepository(dbHandle);
  const alertRepo = new AlertRepository(dbHandle);
  const authRepo = new AuthRepository(dbHandle);
  const authService = new AuthService(authRepo, config);
  const lastWebhookFailByDevice = new Map<string, number>();
  const notifier = new AlertNotifier(authRepo, {
    allowLoopback: Boolean(config.allowLoopbackWebhook),
    onDeliveryFailure: (tr, error) => {
      const nowMs = Date.now();
      const key = `${tr.host_id}:${tr.device_id}`;
      const prev = lastWebhookFailByDevice.get(key) ?? 0;
      if (nowMs - prev < 5 * 60_000) return; // 同一设备 5 分钟内限频去重，防止故障刷屏
      lastWebhookFailByDevice.set(key, nowMs);
      try {
        telemetryRepo.insertDiagnostic({
          diagnostic_id: `diag-${crypto.randomUUID()}`,
          host_id: tr.host_id,
          device_id: tr.device_id,
          collector_name: "notifier",
          level: "warn",
          error_code: "WEBHOOK_DELIVERY_FAILED",
          source: "lhm-api",
          message: `Webhook notification delivery failed after bounded retries: ${error}`,
          remediation: "Verify webhook URL reachability, response status, and network policy in Settings",
          occurred_at: new Date(nowMs).toISOString(),
          details: { rule_id: tr.rule_id, transition: tr.transition },
        });
      } catch {
        // ignore diagnostic write failure during shutdown
      }
    },
  });
  const hub = new RealtimeHub();
  const ipcProcessor = new IpcProcessor(telemetryRepo, hub);
  const healthService = new HealthAnalysisService(
    config,
    telemetryRepo,
    alertRepo,
    hub,
    notifier,
  );

  let manualCheckCb: (() => void) | null = null;

  const app = buildElysiaApp({
    config,
    authService,
    authRepo,
    aggregationRepo,
    alertRepo,
    healthService,
    notifier,
    telemetryRepo,
    hub,
    onManualCheckComplete: () => manualCheckCb?.(),
  });

  return {
    app,
    config,
    dbHandle,
    telemetryRepo,
    aggregationRepo,
    alertRepo,
    authRepo,
    authService,
    healthService,
    notifier,
    ipcProcessor,
    hub,
    setOnManualCheckComplete: (cb) => {
      manualCheckCb = cb;
    },
    close: () => dbHandle.close(),
  };
}

/** Convenience helper for lightweight tests using in-memory SQLite. */
export function createApp(overrides?: Partial<ApiConfig>) {
  return createAppRuntime({ dbPath: ":memory:", ...overrides }).app;
}

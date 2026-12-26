/**
 * Haskell 无状态健康分析引擎 HTTP 客户端（ADR-0004）。
 * - 解耦“传感器最新读数”与“历史趋势窗口”（兼容 12 小时超低功耗模式，不再被 15 分钟窗口误截断）；
 * - 内置单飞互斥锁（防止并发分析造成 alert_states 读写竞态）与连续失败熔断器；
 * - 若引擎超时或不可达，严格降级为 severity="unknown"、score=null 并写入 HEALTH_ENGINE_UNAVAILABLE 诊断，绝不伪造正常。
 */
import {
  createProtocolValidator,
  type AnalyzeRequest,
  type AnalyzeResponse,
  type DeviceStatus,
  type DeviceType,
  type ReadingQuality,
  type SensorReading,
  type Unit,
} from "@lhm/protocol";
import type { ApiConfig } from "../config/env.ts";
import type { AlertRepository } from "../repositories/alertRepo.ts";
import type { TelemetryRepository } from "../repositories/telemetryRepo.ts";
import type { RealtimeHub } from "../websocket/hub.ts";
import type { AlertNotifier } from "./notifier.ts";

export interface AnalysisRunOutcome {
  ok: boolean;
  degraded: boolean;
  reason?: string;
  analyzed_devices: number;
  transitions_count: number;
}

const MIN_HISTORY_WINDOW_MS = 15 * 60_000;
const MAX_HISTORY_WINDOW_MS = 7 * 86_400_000;
const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_COOLDOWN_MS = 60_000;

interface RawReadingItem {
  hostId: string;
  deviceId: string;
  sensorId: string;
  metric: string;
  value: number | null;
  unit: Unit;
  quality: ReadingQuality;
  source: string;
  collectedAt: string;
}

/**
 * Stateless client to the Haskell Health Engine (ADR-0004).
 * Never reports healthy/normal when the engine is unavailable or times out.
 */
export class HealthAnalysisService {
  private readonly validator = createProtocolValidator();
  private inFlight: Promise<AnalysisRunOutcome> | null = null;
  private consecutiveFailures = 0;
  private circuitOpenUntilMs = 0;

  constructor(
    private readonly config: ApiConfig,
    private readonly telemetryRepo: TelemetryRepository,
    private readonly alertRepo: AlertRepository,
    private readonly hub: RealtimeHub,
    private readonly notifier?: AlertNotifier,
  ) {}

  /** 单飞入口：并发调用复用同一在途分析 Promise，杜绝 alert_states 竞态覆盖 */
  runCycle(): Promise<AnalysisRunOutcome> {
    if (this.inFlight) {
      return this.inFlight;
    }
    const task = this.executeCycle().finally(() => {
      this.inFlight = null;
    });
    this.inFlight = task;
    return task;
  }

  /** 优雅停机辅助：在有界超时内等待在途分析任务排空 */
  async waitForIdle(timeoutMs: number = 5000): Promise<void> {
    if (!this.inFlight) return;
    await Promise.race([
      this.inFlight.then(() => undefined, () => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  private async executeCycle(): Promise<AnalysisRunOutcome> {
    const hosts = this.telemetryRepo.listHosts();
    if (hosts.length === 0) {
      return { ok: true, degraded: false, analyzed_devices: 0, transitions_count: 0 };
    }

    const hostId = hosts[0]!.hostId;
    const devices = this.telemetryRepo.listDevices({ hostId });
    if (devices.length === 0) {
      return { ok: true, degraded: false, analyzed_devices: 0, transitions_count: 0 };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // 连续失败触发熔断器冷却期：快速降级为 unknown，避免反复阻塞等待 5s 超时
    if (nowMs < this.circuitOpenUntilMs) {
      const reason = `Health engine circuit breaker open (${this.consecutiveFailures} consecutive failures)`;
      this.alertRepo.recordDegradedAnalysis(
        hostId,
        devices.map((d) => d.deviceId),
        reason,
      );
      return {
        ok: false,
        degraded: true,
        reason,
        analyzed_devices: devices.length,
        transitions_count: 0,
      };
    }

    // 历史窗口按 staleAfterSeconds 动态扩展（至少 15 分钟，上限 7 天），兼容 12 小时低功耗模式
    const historyWindowMs = Math.min(
      MAX_HISTORY_WINDOW_MS,
      Math.max(MIN_HISTORY_WINDOW_MS, this.config.staleAfterSeconds * 1000 * 2),
    );
    const historyFrom = new Date(nowMs - historyWindowMs).toISOString();
    const allSensors = this.telemetryRepo.listSensors();

    const latestReadings: SensorReading[] = [];
    const historyPoints: AnalyzeRequest["history_points"] = [];

    for (const sen of allSensors) {
      // 1. 先独立读取传感器最新一条原始采样（不受时间窗口截断），再按 staleAfterSeconds 判定 stale
      const newestQuery = this.telemetryRepo.querySensorReadings({
        sensorId: sen.sensorId,
        granularity: "raw",
        limit: 1,
      });
      const newest = (newestQuery.items as RawReadingItem[])[0];
      if (!newest) continue;

      const ageSec = (nowMs - Date.parse(newest.collectedAt)) / 1000;
      const effectiveQuality: ReadingQuality =
        newest.quality === "valid" && ageSec > this.config.staleAfterSeconds
          ? "stale"
          : newest.quality;

      latestReadings.push({
        schema_version: "1.0",
        host_id: newest.hostId,
        device_id: newest.deviceId,
        sensor_id: newest.sensorId,
        metric: newest.metric,
        value: newest.value,
        unit: newest.unit,
        quality: effectiveQuality,
        source: newest.source,
        collected_at: newest.collectedAt,
      });

      // 2. 再拉取动态历史窗口供趋势与 MAD/突变异常分析使用
      const histQuery = this.telemetryRepo.querySensorReadings({
        sensorId: sen.sensorId,
        from: historyFrom,
        granularity: "raw",
        limit: 60,
      });
      const rawItems = histQuery.items as RawReadingItem[];
      for (const item of rawItems.slice().reverse()) {
        historyPoints.push({
          device_id: item.deviceId,
          sensor_id: item.sensorId,
          metric: item.metric,
          value: item.value,
          quality: item.quality,
          collected_at: item.collectedAt,
        });
      }
    }

    const rules = this.alertRepo.listRules().map((r) => ({
      rule_id: r.rule_id,
      metric: r.metric,
      device_type: r.device_type,
      device_id: r.device_id ?? null,
      operator: r.operator,
      threshold: r.threshold,
      unit: r.unit,
      duration_seconds: r.duration_seconds,
      severity: r.severity,
      enabled: r.enabled,
    }));

    const reqBody: AnalyzeRequest = {
      schema_version: "1.1",
      host_id: hostId,
      evaluated_at: nowIso,
      rule_version: `rules-count-${rules.length}`,
      devices: devices.map((d) => ({
        device_id: d.deviceId,
        device_type: d.deviceType as DeviceType,
        device_status: d.deviceStatus as DeviceStatus,
      })),
      readings: latestReadings,
      history_points: historyPoints,
      rules,
      // 注：当前 SQLite sensors 表未持久化设备级硬件 crit/max 限值，Haskell 引擎据此按用户规则或通用默认阈值透明标注 threshold_source
      hardware_limits: [],
      prev_alert_states: this.alertRepo.listAlertStates(hostId),
    };

    try {
      const res = await fetch(`${this.config.healthEngineUrl}/v1/analyze`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(reqBody),
        signal: AbortSignal.timeout(this.config.healthEngineTimeoutMs),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const parsed = (await res.json()) as unknown;
      const valid = this.validator.validate("analyze-response", parsed);
      if (!valid.valid) {
        throw new Error("AnalyzeResponse failed JSON Schema validation");
      }

      const response = parsed as AnalyzeResponse;
      this.consecutiveFailures = 0;
      this.circuitOpenUntilMs = 0;
      this.alertRepo.applyAnalyzeResponse(response);

      for (const tr of response.alert_transitions) {
        this.hub.broadcast("alert", tr as unknown as Record<string, unknown>, {
          deviceId: tr.device_id,
        });
      }
      if (this.notifier && response.alert_transitions.length > 0) {
        void this.notifier.dispatchTransitions(response.alert_transitions);
      }

      return {
        ok: true,
        degraded: false,
        analyzed_devices: response.analysis_results.length,
        transitions_count: response.alert_transitions.length,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
        this.circuitOpenUntilMs = Date.now() + CIRCUIT_COOLDOWN_MS;
      }
      this.alertRepo.recordDegradedAnalysis(
        hostId,
        devices.map((d) => d.deviceId),
        reason,
      );
      this.telemetryRepo.insertDiagnostic({
        diagnostic_id: `diag-${crypto.randomUUID()}`,
        host_id: hostId,
        device_id: null,
        collector_name: "health-engine",
        level: "warn",
        error_code: "HEALTH_ENGINE_UNAVAILABLE",
        source: "lhm-api",
        message: `Haskell health engine unavailable (${reason}); degraded analysis state to unknown`,
        remediation:
          "Check lhm-health-engine container/process health and LHM_HEALTH_ENGINE_URL",
        occurred_at: nowIso,
        details: {
          url: this.config.healthEngineUrl,
          consecutive_failures: this.consecutiveFailures,
        },
      });
      return {
        ok: false,
        degraded: true,
        reason,
        analyzed_devices: devices.length,
        transitions_count: 0,
      };
    }
  }
}

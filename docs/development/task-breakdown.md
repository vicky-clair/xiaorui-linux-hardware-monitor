# 原子化任务拆解清单（EGM Mode B — Phase 6 Task Breakdown）

> 规则：每个 `TASK-*` 聚焦 1–3 个关联模块，明确前置依赖、修改范围、验收标准与必须补充的失败路径自动化测试；未获批准的 `TASK-OPT-*` 严格隔离。

---

## Milestone `M0`：核心可靠性与数据完整性

### `TASK-001` — 解耦健康分析最新读数查询与历史窗口（修复 `GF-ARCH-001`）
- **依赖**：无
- **涉及模块（≤3）**：`apps/api/src/services/healthClient.ts`、`apps/api/src/repositories/telemetryRepo.ts`、`apps/api/tests/health_and_alerts.test.ts`
- **实现要点**：
  1. 将每个传感器的“最新一条读数查询”与“趋势历史窗口查询”分离：最新读数按传感器查询最近 1 条采样，结合 `staleAfterSeconds` 判断是否过期（不再受 15 分钟硬编码截断）；
  2. 趋势历史窗口依据 `staleAfterSeconds` 动态扩展（低功耗模式自动拉取 `1h` 聚合或更宽窗口，确保 12h 模式下趋势与异常分析有有效基线）；
  3. 明确处理 `hardware_limits`（优先从传感器元数据注入或诚实记录未配置来源，避免文档与代码不一致）。
- **验收标准与必测失败路径**：
  - 模拟“采样发生在 2 小时前、但 `staleAfterSeconds = 46800`”场景，验证 `healthClient.runCycle()` 仍能正确传出有效 `latestReadings` 而不误报 `unknown`；
  - 模拟“采样超过 `staleAfterSeconds`”场景，验证正确标为 `stale` 而非健康。

### `TASK-002` — SQLite 增量空间回收与热备 fail-closed 校验（修复 `GF-ARCH-002`）
- **依赖**：无
- **涉及模块（≤3）**：`apps/api/src/repositories/aggregationRepo.ts`、`deploy/scripts/backup-sqlite.sh`、`apps/api/tests/ipc_and_db.test.ts`
- **实现要点**：
  1. 在 `aggregationRepo.pruneExpired()` 有记录删除后，执行有界 `PRAGMA incremental_vacuum(200);` 与 `PRAGMA wal_checkpoint(PASSIVE);`；
  2. 在 `deploy/scripts/backup-sqlite.sh` 中，Docker 容器模式改用容器内 `bun:sqlite` 对备份文件执行 `PRAGMA integrity_check`，若无法执行校验或结果非 `ok` 则默认报错退出（fail-closed，拒绝生成 `.sha256`）。
- **验收标准与必测失败路径**：
  - 单元测试验证 `pruneExpired()` 删除过期数据后可安全执行增量回收与 checkpoint，不抛错、不破坏未过期数据；
  - Shell 语法检查（`bash -n`）通过，并在后续 L3 部署前实测热备输出 `integrity=ok`。

### `TASK-003` — 分析单飞锁、失败熔断与 Haskell 引擎并发/超时加固（修复 `GF-ARCH-003`）
- **依赖**：`TASK-001`
- **涉及模块（≤3）**：`apps/api/src/services/healthClient.ts`、`core/health-engine/app/Main.hs`、`apps/api/tests/health_and_alerts.test.ts`
- **实现要点**：
  1. `HealthAnalysisService.runCycle()` 引入单飞互斥（并发触发复用当前在途 Promise 或排队最新一轮），防止 `alert_states` 并发读写 TOCTOU；
  2. 增加连续失败熔断（连续 3 次不可达后进入 60s 短路冷却，直接降级 `unknown` 不重复阻塞 5s 超时）；
  3. `core/health-engine/app/Main.hs` 引入 `QSem` 并发连接上限（如 `8`）、`System.Timeout.timeout`（5s 读超时）及结构化错误日志（移除静默吞异常）。
- **验收标准与必测失败路径**：
  - 单元测试验证并发两次 `runCycle()` 仅向 Haskell 发送 1 次请求；连续 3 次失败后第 4 次在毫秒级快速降级；
  - Haskell `cabal build all && cabal test all` 全绿。

---

## Milestone `M1`：IPC 健壮性、容器只读隔离与优雅停机

### `TASK-004` — IPC 服务端连接上限/空闲超时/背压与 ADR-0003 12h 修订（修复 `GF-ARCH-004`）
- **依赖**：无
- **涉及模块（≤3）**：`apps/api/src/ipc/unixServer.ts`、`docs/decisions/0003-agent-api-ipc.md`、`apps/api/tests/ipc_and_db.test.ts`
- **实现要点**：
  1. `unixServer.ts` 强制最大并发连接数（默认 `4`，超限优雅拒绝）、空闲连接超时回收与 `socket.write()` 返回 `false` 时的背压告警/保护；
  2. 修订 `ADR-0003`，明确 12 小时超低功耗模式下的连接/心跳生命周期（补充登记，不推翻原决策）。
- **验收标准与必测失败路径**：
  - 单测覆盖超限连接拒绝与正常重连恢复。

### `TASK-005` — Docker Compose 最小权限与启动恢复加固（修复 `GF-ARCH-008`、`009`、`019`）
- **依赖**：无
- **涉及模块（≤3）**：`deploy/docker/docker-compose.yml`、`deploy/docker/.env.example`、`docs/decisions/0006-agent-permission-model.md`
- **实现要点**：
  1. 从默认 `LHM_ALLOWED_ORIGINS` 移除未交付的 `tauri://localhost,http://tauri.localhost`（在 `.env.example` 注释说明 v2 桌面端按需追加）；
  2. 为 `api` 与 `web` 容器补充 `read_only: true` 与最小 `tmpfs`（`/tmp`、Nginx cache/run 目录）；
  3. 为三容器 healthcheck 补充 `start_interval: 5s`（保留运行期 `interval: 5m` 低功耗收益）；
  4. 对齐 `ADR-0006` 中 IPC 目录权限为 `0770`。
- **验收标准与必测失败路径**：
  - `docker compose config` 校验通过，并在后续 L3 部署中验证三容器在 `read_only: true` 下均为 `healthy` 且无只读文件系统写报错。

### `TASK-006` — 异步有界优雅停机与手动巡检防抖去重（修复 `GF-ARCH-010`）
- **依赖**：`TASK-003`
- **涉及模块（≤3）**：`apps/api/src/index.ts`、`apps/api/src/routes/extensions.ts`、`apps/api/tests/phase6_extensions.test.ts`
- **实现要点**：
  1. `index.ts` `shutdown` 改为异步停机：停接新连接，在最多 5s 超时内等待在途 `runCycle()` / Webhook 排空，执行 `wal_checkpoint(TRUNCATE)` 后再退出；
  2. `POST /api/v1/system/check` 执行完成后取消待触发的 3s `ingestDebounce`，消除单次手动巡检双重触发。
- **验收标准与必测失败路径**：
  - 单测验证手动巡检回调正确清除防抖计时器，不重复运行两轮分析。

---

## Milestone `M2`：可观测性与细节收口

### `TASK-007` — Webhook 失败持久化诊断与有界重试（修复 `GF-ARCH-011`）
- **依赖**：无
- **涉及模块（≤3）**：`apps/api/src/services/notifier.ts`、`apps/api/tests/phase6_extensions.test.ts`
- **实现要点**：
  1. 单条 Webhook 投递失败时执行最多 2 次指数退避有界重试（总耗时有界，严守禁止无限重试红线）；
  2. 最终失败时通过限频机制写入 `health_events`（`WEBHOOK_DELIVERY_FAILED`），使管理员可在诊断页观测。
- **验收标准与必测失败路径**：
  - 单测模拟前两次 503 第三次 200 验证重试成功；模拟持续 500 验证 2 次重试后停止并写入诊断事件。

### `TASK-008` — 保留清理日志补全与过时注释同步（修复 `GF-ARCH-013`、`022`）
- **依赖**：`TASK-002`
- **涉及模块（≤3）**：`apps/api/src/index.ts`、`apps/api/tests/ipc_and_db.test.ts`
- **实现要点**：
  1. `apps/api/src/index.ts` 保留清理日志条件纳入 `analysisDeleted || eventsDeleted || auditDeleted`；
  2. 同步修正 `apps/api/src/index.ts:4` 过时头部注释。
- **验收标准与必测失败路径**：
  - `bun run typecheck && bun run test:api` 全部通过。

---

## 隔离的未批准 / 延后任务池（`TASK-OPT-*` — 严禁在当前 v1 周期内执行）

| 任务 ID | 来源 | 内容 | 隔离原因 |
| ------- | ---- | ---- | -------- |
| `TASK-OPT-001` | `GF-ARCH-012` | 将 `agent-ctrl.sock` 收敛至 `ipc.sock` 双向 JSON 控制帧 | 延后至 v2，避免 v1 稳定期引入不必要协议改造 |
| `TASK-OPT-002` | `GF-ARCH-018` | 新增 `(sensor_id, id)` 索引或 `sensor_latest_readings` 物化表 | 12h 低功耗单机模式下无性能瓶颈，延后至高频多年度场景 |
| `TASK-OPT-003` | `OQ-001` / `OQ-002` / `ADR-0010` | Tauri 2 桌面端实机打包、多主机 HTTPS 上报与 IPMI/Redfish 采集 | 已正式决策延后至 Phase 13 / v2 |

# 独立 Goldfish 架构审查报告（EGM Mode B — Phase 4）

> 审查日期：2026-12-26｜审查基线：`main` @ `b0ae51e` + Phase 0–3 治理文档  
> 审查方式：4 个全新上下文、严格只读的独立 Goldfish 子代理并行交叉审阅（`egm-design` / `egm-codebase-details` / `egm-zoom-out` / `egm-comprehension`），本阶段**零源码与既有文档修改**。

---

## 一、审查总览与共识亮点

| 严重级别 | 去重后数量 | 分布说明 |
| -------- | :--------: | -------- |
| **Critical** | **0** | 核心红线（数据真实性、四语言隔离、最小权限非 root、唯一写库者）无越界 |
| **High** | **8** | 4 项架构/可靠性代码隐患（12h 模式与 15m 窗口失配、SQLite 空间未回收与热备跳过校验、引擎无单飞/超时、IPC 契约与 12h 冲突）；2 项部署/安全文档失配（`LHM_IPC_GID` 错名、`只读隔离目录` 误述）；2 项 YAGNI/文档结构高优项（`deploy/README.md` 断链与缺失步骤、空壳目录与 `tauri://` 提前泄漏） |
| **Medium** | **9** | 容器 `read_only` 漂移、优雅停机与巡检双触发、Webhook 失败无持久诊断、双 Socket 协议对称性、3 张表保留策略文档/日志缺口、Phase 1 状态跨文档滞后、可执行 README 缺本地启动命令、术语/缩写未首现展开 |
| **Low** | **5** | `getCoverage` 全表聚合索引、Compose `start_interval` 恢复延迟、GHC 声明位置、`SITEMAP` 漏收 `system-architecture.md`、`index.ts` 注释过时 |

**4 路独立核验确认的强项**：
- `AGENTS.md §3` 四语言边界、非 root 容器、Digests 锁定、9 类采集器与 16 视图控制台主链路均与文档高度一致。
- 已批准的 `ADR-0001`~`ADR-0009` 属于清晰的工程权衡，未发现过度引入时序库或消息队列的反模式。

---

## 二、去重分级问题清单（供 Phase 5 逐项裁决）

### High（高优先级，共 8 项）

| ID | 来源视角 | 问题摘要 | 关键证据（`file:line`） | 根因与实际影响 | 建议方案 |
| -- | -------- | -------- | ---------------------- | -------------- | -------- |
| `GF-ARCH-001` | `design` | **12h 超低功耗模式与健康分析 15 分钟窗口失配，且 `hardware_limits` 硬编码为空** | `deploy/systemd/lhm-agent.service:15`（`43200s`）；`apps/api/src/services/healthClient.ts:57-79,137` | `healthClient.ts` 仅查最近 15 分钟 `raw` 采样，12h 模式下定时维护或巡检超时会导致 `latestReadings` 为空而误报 `unknown`；`hardware_limits: []` 与 `health-engine.md:30-35` 不一致 | 解耦“最新读数查询（按 `staleAfterSeconds`）”与“趋势历史窗口”；接入或诚实标注 `hardware_limits` |
| `GF-ARCH-002` | `design` | **SQLite `INCREMENTAL` 空间回收从未触发，且 `backup-sqlite.sh` 可静默跳过完整性校验** | `apps/api/src/repositories/db.ts:37`、`aggregationRepo.ts:95-191`；`deploy/scripts/backup-sqlite.sh:24-30,66-70` | 未调用 `PRAGMA incremental_vacuum(N)` 与 `wal_checkpoint(PASSIVE)`，长期运行删数据不释空间；宿主机缺 `sqlite3`/`python3` 时 `CHECK_RES="skipped"` 仍返回 `0` | `pruneExpired()` 末尾增加有界 `incremental_vacuum(200)` 与 `wal_checkpoint(PASSIVE)`；备份脚本在容器内用 `bun:sqlite` 强校验并 fail-closed |
| `GF-ARCH-003` | `design` | **Haskell 引擎缺并发上限/读超时/错误日志；Bun `runCycle()` 缺单飞锁与熔断器** | `core/health-engine/app/Main.hs:72-74,101,132-152`；`apps/api/src/services/healthClient.ts:45-190` | 并发 `runCycle()`（定时+防抖+手动巡检）存在 `alert_states` TOCTOU 竞态；Haskell 无界 `forkIO` + 静默吞异常违反 `security.md:40` | `runCycle()` 加单飞互斥与连续失败熔断；Haskell 加 `QSem` 并发上限、`System.Timeout` 与结构化错误日志 |
| `GF-ARCH-004` | `design` | **IPC 服务端未落地连接上限/空闲超时/背压，且 `ADR-0003` 10s/30s 心跳与 12h 模式契约冲突** | `docs/decisions/0003-agent-api-ipc.md:33`；`apps/api/src/ipc/unixServer.ts:51-99`；`packages/protocol/typescript/src/framing.ts:44-50` | 规格层长连接 10s 心跳与 12h 休眠矛盾；API 侧无法回收僵死连接，小分片缓冲为 $O(N^2)$ 拷贝 | 修订 `ADR-0003` 明确 12h 模式连接语义；`unixServer.ts` 补连接上限（`<=4`）、空闲超时与写背压检查 |
| `GF-ARCH-005` | `codebase` | **`deploy/systemd/README.md` 环境变量错名（`LHM_IPC_GID`）且权限写错（`0750` vs `0770`）** | `deploy/systemd/README.md:15` vs `deploy/docker/docker-compose.yml:34`（`LHM_GID`）& `lhm-agent.service:23`（`0770`） | 运维按文档配 `LHM_IPC_GID` 会被 Compose 静默忽略，按 `0750` 配置会导致 API 容器 `EACCES` 无法创建 `ipc.sock` | 立即修正 `deploy/systemd/README.md:15` 为 `LHM_GID` 与 `0770` |
| `GF-ARCH-006` | `codebase` + `design` + `zoom-out`（三路共识） | **`system-architecture.md` 将 IPC 挂载目录误述为“只读隔离目录”** | `docs/architecture/system-architecture.md:43` vs `deploy/docker/docker-compose.yml:67`（读写挂载） | 误导运维误加 `:ro`，将导致 `lhm-api` 绑定 `ipc.sock` 失败；同时 API 容器可改写 `agent-ctrl.sock` | 短期修正文档为“0770 共享组隔离目录”；中长期考虑拆双目录或复用 `ipc.sock` 双向控制帧 |
| `GF-ARCH-007` | `comprehension` | **`deploy/README.md` 两处 ADR 相对路径断链，且缺少首次部署与无损升级操作顺序** | `deploy/README.md:3`（`../../docs/decisions/` 跳出仓库根）、`deploy/README.md:1-18` | 新成员点击 ADR 404，且无法仅凭入口文档得知初始化用户/tmpfiles/`.env`/热备/启动顺序 | 修正为 `../docs/decisions/`，补充 5 步快速部署与无损升级最小命令序列 |
| `GF-ARCH-008` | `zoom-out` | **未交付的 Tauri 2 脚手架已向生产 `docker-compose.yml` 泄漏 `tauri://` Origin，且顶层 `tests/` 4 个空壳目录造成布局分裂** | `deploy/docker/docker-compose.yml:62`、`apps/desktop/`；`tests/{fixtures,hardware-simulation,integration,protocol}/.gitkeep` | 延后至 v2 的桌面端提前扩大了生产 CORS/WS Origin 放行面；空壳测试目录误导协作者 | 从默认 `LHM_ALLOWED_ORIGINS` 移除 `tauri://`（文档注明按需追加）；按 `OQ-004` 在 Phase 9 填充 `tests/fixtures/` 或精简空占位 |

---

### Medium（中优先级，共 9 项）

| ID | 来源视角 | 问题摘要 | 关键证据（`file:line`） | 影响与建议 |
| -- | -------- | -------- | ---------------------- | ---------- |
| `GF-ARCH-009` | `design` | `api` 与 `web` 容器未配 `read_only: true` + `tmpfs`（仅 `health-engine` 配置），且 `ADR-0006` `0750` 与服务 `0770` 漂移 | `deploy/docker/docker-compose.yml:12,30-96`、`docs/decisions/0006-agent-permission-model.md:24` | 补充只读根文件系统 + 最小 `tmpfs`，对齐 `ADR-0006` 权限记录 |
| `GF-ARCH-010` | `design` | 优雅停机同步 `process.exit(0)` 未排空在途分析/Webhook；手动全局巡检与 3s `ingestDebounce` 双重触发 | `apps/api/src/index.ts:108-114,138-145`、`apps/api/src/routes/extensions.ts:81-98` | 改为异步有界排空停机 + `wal_checkpoint(TRUNCATE)`；巡检后清除待触发防抖 |
| `GF-ARCH-011` | `design` | Webhook 串行发送无总超时预算、失败仅 `console.warn` 不落库诊断也无有限重试 | `apps/api/src/services/notifier.ts:242-265` | 失败写入限频 `health_events`，加有界重试（最多 2 次）与并发/预算控制 |
| `GF-ARCH-012` | `zoom-out` | `agent-ctrl.sock` 明文 `SCAN\n` 与 `ipc.sock` 4B JSON 双 Socket/双协议不对称 | `docs/architecture/system-architecture.md:14,42`、`docs/decisions/0003-agent-api-ipc.md:17-36` | 若长期保留须补 ADR-0003 修订，后续可考虑收敛至 `ipc.sock` 双向 JSON 帧 |
| `GF-ARCH-013` | `codebase` | `docs/database/schema.md §5` 遗漏 `analysis_results`/`health_events`/`audit_logs` 自动清理说明，且 `index.ts` 未在仅清理这 3 表时输出日志；`system-architecture.md:66` 少计 1 张业务表（20 vs 21） | `docs/database/schema.md:57-66`、`aggregationRepo.ts:159-181`、`index.ts:86-91`、`system-architecture.md:39,66` | 文档补齐 3 表清理策略并更正为 21 张业务表；`index.ts` 补齐清理日志判定 |
| `GF-ARCH-014` | `comprehension` + `zoom-out` | Phase 1 状态与 L0/L3 部署实况跨文档滞后（`requirements-analysis.md` 仍标草案、`status.md` 日期/UI 同步态滞后、`SITEMAP` 仍列根 `AUDIT_REPORT.md`） | `docs/requirements/requirements-analysis.md:3,53,67`、`docs/status.md:7-8`、`docs/SITEMAP.md:64` | 同步 `requirements-analysis.md`、`status.md`、`SITEMAP.md` 状态，收敛单一状态来源 |
| `GF-ARCH-015` | `comprehension` | 4 个可执行模块 README 缺少本地启动命令与必需环境变量说明 | `apps/api/README.md`、`apps/web/README.md`、`agents/linux-agent/README.md`、`core/health-engine/README.md` | 各补 2–3 行本地启动命令与前置配置说明 |
| `GF-ARCH-016` | `comprehension` | `agents/linux-agent/README.md:8` 将三维误写为“能力/质量/状态四维分类”；`L0/L3`、`EGM Mode B`、`H-1`、`MAD`、`UDS`、`BDF/WWN/NGUID` 首次出现未展开定义 | `agents/linux-agent/README.md:6,8,24`、`docs/SITEMAP.md:1,13,15`、`docs/architecture/system-architecture.md:14,36-43` | 修正 Agent 三维边界表述，为首现术语补括号释义与跨文档超链接 |
| `GF-ARCH-017` | `zoom-out` | 缺少“共享协议最小面”红线，展示层元数据存在向四语言协议渗透的趋势 | `docs/research/technology-comparison.md:31-37`、`docs/status.md:20` | 明确 `packages/protocol` 仅存原始硬件事实与分析必需字段，文案/释义完全下沉前端 |

---

### Low（低优先级，共 5 项）

| ID | 来源视角 | 问题摘要 | 关键证据（`file:line`） | 建议方案 |
| -- | -------- | -------- | ---------------------- | -------- |
| `GF-ARCH-018` | `design` | `getCoverage()` 与 `healthClient.ts` 在高频多传感器场景存在 `MAX(id)` 大范围扫描与 N+1 查询 | `apps/api/src/repositories/telemetryRepo.ts:690-698`、`healthClient.ts:62-69` | 后续新增 `(sensor_id, id)` 索引或 `sensor_latest_readings` 物化表 |
| `GF-ARCH-019` | `zoom-out` | Compose 三容器 `interval: 5m` 叠加 `service_healthy` 串行依赖会放大冷启动恢复等待 | `deploy/docker/docker-compose.yml:22,47,85` | 补充 `start_interval: 5s`，兼顾启动速度与运行期 5m 低功耗 |
| `GF-ARCH-020` | `codebase` | `docs/architecture/versions.md:19` GHC 锁定位置写为 `cabal.project`（实际在 `Dockerfile.health-engine:2`） | `docs/architecture/versions.md:19` vs `core/health-engine/cabal.project:1-3` | 更正声明位置指向 `Dockerfile.health-engine` 与 `cabal.project.freeze` |
| `GF-ARCH-021` | `codebase` | `docs/SITEMAP.md:27` 架构索引漏收 Phase 3 新增的 `system-architecture.md` | `docs/SITEMAP.md:27` | 补充 `[system-architecture.md](architecture/system-architecture.md)` |
| `GF-ARCH-022` | `codebase` | `apps/api/src/index.ts:4` 头部注释仍写“60 秒聚合与每小时清理”（实际为事件防抖 + `LHM_MAINTENANCE_INTERVAL_SECONDS`） | `apps/api/src/index.ts:4` vs `apps/api/src/index.ts:42-46,115-127` | 同步更新头部注释 |

# Phase 4 架构审查裁决与基线收敛（EGM Mode B — Phase 5）

> 裁决日期：2026-12-26｜输入报告：[goldfish-architecture-review.md](goldfish-architecture-review.md)  
> 严格遵守 EGM 裁决纪律：**仅已在 Phase 5 实际修改并核验的纯文档项才标记为 `Resolved`；任何需要修改源码、部署配置或 ADR 的条目一律标记为 `Accepted`（待 Phase 6 拆解任务并在 Phase 8 执行验证后方可转 `Resolved`）**。

---

## 一、裁决汇总

| 状态 | 数量 | 编号清单 | 说明 |
| ---- | :--: | -------- | ---- |
| **Resolved**（已实修并验证） | **19** | `M0`（`001`~`003`）、`M1`（`004`、`008`、`009`、`010`、`019`）、`M2`（`011`、`013`、`022`）与纯文档实修（`005`、`006`、`007`、`014`、`015`、`016`、`020`、`021`） | 全部已落地并通过 L0 回归验证（Compose `read_only` 与热备待 Phase 9/11 L3 实机复核） |
| **Accepted**（待执行） | **0** | — | Phase 8 `M0`~`M2` 已全部清零 |
| **Deferred**（延后至 v2 / 演进） | **3** | `GF-ARCH-012`、`017`、`018` | 保留 v1 稳定性或列为架构治理红线，v2 按需演进 |
| **Rejected** | **0** | — | 全部 22 项发现均具实证依据，无驳回项 |

---

## 二、逐项裁决明细（`GF-ARCH-001` ~ `GF-ARCH-022`）

| ID | 级别 | 裁决状态 | 处置与归属说明 |
| -- | :--: | :------: | -------------- |
| `GF-ARCH-001` | High | **Resolved** | `M0` `TASK-001` 已落地：`healthClient.ts` 解耦传感器最新读数与动态历史窗口（兼容 12h 低功耗模式），已在 `health_and_alerts.test.ts` 通过 2h 有效/14h 过期回归测试。 |
| `GF-ARCH-002` | High | **Resolved** | `M0` `TASK-002` 已落地：`aggregationRepo.pruneExpired()` 末尾执行 `incremental_vacuum(200)` + `wal_checkpoint(PASSIVE)`；`backup-sqlite.sh` 容器模式改用 `bun:sqlite` 强校验 `integrity_check` 并 fail-closed（部署前 L3 实测热备）。 |
| `GF-ARCH-003` | High | **Resolved** | `M0` `TASK-003` 已落地：`healthClient.ts` 增加单飞互斥锁与 3 次失败熔断；Haskell `Main.hs` 增加 `QSem(8)` 并发上限、5s 读超时与结构化 WARN 日志，L0 全量单测与 `-Wall` 构建通过。 |
| `GF-ARCH-004` | High | **Resolved** | `M1` `TASK-004` 已落地：`unixServer.ts` 补最大连接上限（4）、参数化空闲连接超时回收与写背压保护；`ADR-0003` 已补记 12h 低功耗模式语义。 |
| `GF-ARCH-005` | High | **Resolved** | 已在 [deploy/systemd/README.md](../../deploy/systemd/README.md) 修正 `LHM_IPC_GID` → `LHM_GID` 及 `0750` → `0770`。 |
| `GF-ARCH-006` | High | **Resolved** | 已在 [docs/architecture/system-architecture.md](../architecture/system-architecture.md) 修正为 `0770 共享组隔离目录`（消除误加 `:ro` 风险）。 |
| `GF-ARCH-007` | High | **Resolved** | 已在 [deploy/README.md](../../deploy/README.md) 修复两处 ADR 断链（`../docs/decisions/`）并补齐 5 步快速部署与无损升级顺序。 |
| `GF-ARCH-008` | High | **Resolved** | `M1` `TASK-005` 已落地：`docker-compose.yml` 与 `.env.example` 默认移除 `tauri://` Origin（注释注明 v2 按需追加）；`tests/fixtures/` 按 `OQ-004` 归入 Phase 9 填充。 |
| `GF-ARCH-009` | Medium | **Resolved** | `M1` `TASK-005` 已落地：`api` 与 `web` 容器补充 `read_only: true` + 最小 `tmpfs`，`ADR-0006` 对齐 `0770` 目录权限（待 L3 部署实机复核）。 |
| `GF-ARCH-010` | Medium | **Resolved** | `M1` `TASK-006` 已落地：`index.ts` 改为有界异步优雅停机 + `wal_checkpoint(TRUNCATE)`；`POST /api/v1/system/check` 完成后自动清除待触发 `ingestDebounce` 并通过回归测试。 |
| `GF-ARCH-011` | Medium | **Resolved** | `M2` `TASK-007` 已落地：`notifier.ts` 增加最多 2 次指数退避有界重试与 15s 批预算，`app.ts` 接入 5 分钟每设备限频诊断落库（`WEBHOOK_DELIVERY_FAILED`），单测验证通过。 |
| `GF-ARCH-012` | Medium | **Deferred** | v1 保持 `ipc.sock` + `agent-ctrl.sock` 现有稳定运行形态（在 `ADR-0003` 修订中补充登记），v2 统一考虑收敛为双向 JSON 控制帧。 |
| `GF-ARCH-013` | Medium | **Resolved** | `M2` `TASK-008` 已落地：文档（21 张业务表与 3 表清理策略）及 `apps/api/src/index.ts` 全 7 表清理日志判定均已补全并验证。 |
| `GF-ARCH-014` | Medium | **Resolved** | 已同步更新 [requirements-analysis.md](../requirements/requirements-analysis.md) 确认态与 [SITEMAP.md](../SITEMAP.md) 归档说明。 |
| `GF-ARCH-015` | Medium | **Resolved** | 已在 `agents/linux-agent`、`apps/api`、`apps/web`、`core/health-engine` 4 个模块 README 补齐本地启动命令与配置前置说明。 |
| `GF-ARCH-016` | Medium | **Resolved** | 已修正 `agents/linux-agent/README.md` 三维边界表述，并在各入口文档首次出现处展开 `L0/L3`、`UDS`、`MAD`、`PCI BDF/WWN/NGUID` 等术语。 |
| `GF-ARCH-017` | Medium | **Deferred** | 采纳为协议演进治理原则（后续新字段仅存原始硬件事实与分析必需项，展示文案下沉前端），不破坏现有 v1.2 协议兼容。 |
| `GF-ARCH-018` | Low | **Deferred** | 当前 12h 低功耗单机模式下无性能瓶颈；若未来启用 5s 高频多年度存储，在 v2 补充 `(sensor_id, id)` 索引或 `sensor_latest_readings` 物化表。 |
| `GF-ARCH-019` | Low | **Resolved** | `M1` `TASK-005` 已落地：`docker-compose.yml` 三容器 healthcheck 均补充 `start_interval: 5s`。 |
| `GF-ARCH-020` | Low | **Resolved** | 已修正 [docs/architecture/versions.md](../architecture/versions.md) 第 19 行 GHC 锁定位置。 |
| `GF-ARCH-021` | Low | **Resolved** | 已在 [docs/SITEMAP.md](../SITEMAP.md) 架构文档索引补充 `system-architecture.md` 链接。 |
| `GF-ARCH-022` | Low | **Resolved** | `M2` `TASK-008` 已落地：已同步更新 `apps/api/src/index.ts:4` 头部注释。 |

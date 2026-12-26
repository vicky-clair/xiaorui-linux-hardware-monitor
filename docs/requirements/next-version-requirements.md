# 下一版本需求规划（EGM Mode B — Phase 13 Next-Version Requirements）

> 规划日期：2026-12-26｜适用版本：`v1.1.0`（稳定增强）与 `v2.0.0`（架构演进）  
> 规则：严格区分 **Bug Fixes（缺陷修复）**、**Enhancements（体验与运维增强）** 与 **RFC Architecture Change Proposals（须经新 ADR 批准的架构提案）**；在未获批准前不提前实现任何代码。

---

## 一、Bug Fixes（`v1.1.0` 优先收口 — 来自 Phase 10 非阻断遗留）

| ID | 关联来源 | 需求描述 | 涉及模块 |
| -- | -------- | -------- | -------- |
| `V2-BUG-001` | `CQ-M-004` / `CQ-L-002..004` | 前端异步防竞态与微缺陷收口：温度历史页/存储页/设备页加请求取消或序号守卫、`<ErrorState>` 补 `onRetry`、`selfTestLastHours === 0` 正确显示、告警一键预设加禁用防双击、登出取消全局轮询 | `apps/web` |
| `V2-BUG-002` | `CQ-M-005` / `CQ-M-006` | SQLite 存量库 `auto_vacuum` 状态检测与一次性 `VACUUM` 指引；`pruneExpired()` 补充过期 `app_sessions` 与 `login_attempts` 清理，并对断连重放的过期原始行补算 1m 桶 | `apps/api` |
| `V2-BUG-003` | `CQ-M-007` / `CQ-L-001` | `notifier.ts` 在首试前同样检查 `dispatchBudgetMs`，并在 `shutdown()` 关库前等待后台 Webhook 排空 | `apps/api` |
| `V2-BUG-004` | `CQ-M-008` / `CQ-M-011` / `CQ-L-006` | 修复 `/export/readings` 10,000 行被仓储截断为 2,000 行；`agentControl.ts` 超时显式 `socket.end()`；删告警规则同步清理 `alert_states`；`stale_after_seconds` DB 配置全局生效；禁止降级最后一名 `admin` | `apps/api` |
| `V2-BUG-005` | `CQ-M-009` / `CQ-M-010` / `CQ-L-007` | Rust Agent 落实指数退避延迟计时；`smart_temp` 同步上报 `Standby` 状态；补齐 Intel GPU 温度读取、NVML 句柄惰性复用与 AMD GPU 温度指标名统一；`command.rs` 改 `try_join!` | `agents/linux-agent` |
| `V2-BUG-006` | `CQ-M-011` | Haskell `Scoring.hs` 显式处理 `DeviceOffline` 返回 `SeverityUnknown`；`Anomaly.hs` `fmt1` 改 `Integer` 防溢出 | `core/health-engine` |
| `V2-BUG-007` | `CQ-L-005` | `backup-sqlite.sh` 生成相对文件名 `.sha256` 便于异机校验；`restore-sqlite.sh` 采用同目录临时文件 + 原子 `mv -f` | `deploy/scripts` |

---

## 二、Enhancements（`v1.1.0` 可观测性与测试增强）

| ID | 关联来源 | 需求描述 | 价值 |
| -- | -------- | -------- | ---- |
| `V2-ENH-001` | `RISK-010` / `KI-005` | 在 CI（`scripts/ci.ps1` / `.github/workflows/ci.yml`）集成非破坏性依赖安全扫描（`bun audit` / `cargo audit`）与 SBOM 导出 | 及时发现传递依赖 CVE |
| `V2-ENH-002` | Phase 10 覆盖表 | 为当前零测试入口补齐自动化测试：`startUnixIpcServer`（Linux）、`PATCH/DELETE /alert-rules`、`core/health-engine/app/Main.hs` HTTP 解析与限流、`agent-core/src/host.rs` | 消除剩余测试盲区 |
| `V2-ENH-003` | `KI-001` | 具备真实 NVMe / NVIDIA / AMD 硬件测试环境时，执行 L3 实机采集验证并补充脱敏夹具至 `tests/fixtures/` | 补齐真实硬件验证矩阵 |
| `V2-ENH-004` | `OQ-005` | 完成 `048f145` 部署后 7 天连续运行观测报告（SQLite 体积、WAL 大小、容器内存与零异常日志），归档至 `docs/qa/` | 达成长期稳定性正式验收 |

---

## 三、RFC 架构变更提案（`v2.0.0` — 须先通过新 ADR / 批准 `ADR-0010`）

| RFC ID | 关联来源 | 提案内容 | 准入前置 |
| ------ | -------- | -------- | -------- |
| `RFC-001` | `ADR-0010` / `OQ-002` | **多主机远程推送（HTTPS + 每主机独立令牌）与可选 IPMI / Redfish 带外硬件采集** | 需项目所有者将 `ADR-0010` 由 `proposed` 置为 `accepted` |
| `RFC-002` | `OQ-001` / `FEAT-016` | **Tauri 2 桌面客户端正式打包与分发**（Windows WebView2 / Linux GTK，按需开启 `tauri://` Origin 与自动发现局域网实例） | 需明确目标桌面平台与签名分发策略 |
| `RFC-003` | `TASK-OPT-001` / `GF-ARCH-012` | **单 Socket 双向控制帧收敛**：将 `agent-ctrl.sock` 收敛为 `ipc.sock` 内的标准 JSON `scan_request` 帧 | 需修订 `ADR-0003` 与 `packages/protocol` v1.3 |
| `RFC-004` | `TASK-OPT-002` / `GF-ARCH-018` | **高频多年度查询加速**：新增 `(sensor_id, id)` 索引或 `sensor_latest_readings` 物化表 | 仅在启用 ≤5s 高频且多主机/多年度存储时通过新 Migration 引入 |

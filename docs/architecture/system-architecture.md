# 正式系统架构规格（EGM Phase 3 — Formal System Architecture）

> 状态：Phase 3 架构基线（待项目所有者确认后作为 Phase 4 独立 Goldfish 架构审查的正式输入）  
> 约束声明：本规格**仅基于已批准的 `ADR-0001`~`ADR-0009` 与已确认的 Phase 1 需求基线**；所有 `Proposed` 或延后项均明确标注为 `N/A / Deferred (v2)`，不引入任何未批准技术选型。

---

## 1. 系统拓扑与信任边界

```mermaid
flowchart LR
    subgraph Host["Debian 13 宿主机（非 root systemd）"]
        HW["Linux 硬件接口\n/sys /proc smartctl nvme df"]
        Agent["lhm-agent (Rust)\n9 采集器 + 有界缓冲"]
        UDS["/run/linux-hardware-monitor/\nipc.sock + agent-ctrl.sock\n(0770 目录隔离)"]
        HW --> Agent
        Agent <--> UDS
    end

    subgraph Docker["Docker Compose 内网（全部非 root 容器）"]
        API["lhm-api (Bun + Elysia)\n唯一 SQLite 写入者\nREST + WS + IPC + Webhook"]
        DB[("SQLite WAL 持久卷\nlhm_sqlite_data")]
        HE["lhm-health-engine (Haskell)\n纯函数无状态 HTTP :8090"]
        Web["lhm-web (Nginx Unprivileged)\n静态 React 19 + 反向代理 :8080"]
        UDS <--> API
        API <--> DB
        API <--> HE
        Web <--> API
    end

    Browser["局域网浏览器\nHTTP :18080 / 可选 HTTPS"] <--> Web
    API -. "HMAC-SHA256 + SSRF/DNS 拦截" .-> Webhook["局域网/外部 Webhook"]
```

---

## 2. 核心数据流与控制流

### 2.1 常规遥测与 12 小时超低功耗采集流
1. **采集与标准化**：`lhm-agent` 按分层周期采集硬件；对机械硬盘严格执行 `-n standby` 检测，休眠盘仅上报 `device_status = standby`，绝不唤醒。
2. **分帧上报**：通过 `ipc.sock`（4 字节大端长度前缀 + JSON 负载）发送 `hello`、`inventory`、`sensor_readings`、`smart_report`、`collector_status`、`diagnostic`、`heartbeat`。
3. **校验与幂等入库**：`lhm-api` 使用 Ajv 校验协议，按 `(agent_instance_id, sequence)` 去重（`sequence = 0` 专用于控制帧不去重），单事务写入 SQLite WAL，并通过 WebSocket Hub 增量推送至已认证浏览器客户端。
4. **维护与失联检测**：`lhm-api` 定时执行 1m/1h 重入聚合（同一时间窗口重复执行结果一致）、按保留策略分批清理，以及绑定 `stale_after_seconds`（[schema.md](../database/schema.md) 与 `LHM_STALE_AFTER_SECONDS`）的心跳超时检测（仅将超时 `online` 标记为 `offline`，绝不触碰 `standby` 盘）。

### 2.2 按需手动全局健康检测流（Zero-Polling On-Demand）
1. 管理员点击总览页「立即全局健康检测」→ `POST /api/v1/system/check`（`admin` RBAC + 10 秒冷却限流）。
2. `lhm-api` 通过 `0770` 共享组隔离目录（`/run/linux-hardware-monitor/`）中的 `agent-ctrl.sock` 发送 `SCAN\n` → `lhm-agent` 立即执行一次全量硬件采样并通过 `ipc.sock` 上报。
3. `lhm-api` 汇总最新读数、历史窗口、规则与上一 `alert_states`，调用 `POST http://health-engine:8090/v1/analyze` → Haskell 纯计算返回 `analysis_results`、`alert_transitions`、`next_alert_states` → `lhm-api` 单事务落库并异步分发 Webhook。

---

## 3. 安全与隔离矩阵（ADR-0006 / ADR-0009）

| 组件 | 运行身份 | 网络暴露 | 宿主机挂载 | 强制禁止项 |
| ---- | -------- | -------- | ---------- | ---------- |
| `lhm-agent` | 非 root 系统用户（systemd 最小 Capabilities） | 无监听端口（仅本地 UDS） | 只读 `/sys` `/proc` + 受控白名单命令 | 禁止写 SQLite、拼接 Shell、无超时命令 |
| `lhm-api` | 非 root 容器用户 | 仅 Docker 内部网络 `:3000` | 仅 `/run/linux-hardware-monitor` 目录与本地 SQLite 卷 | 禁止访问 `/sys` `/proc` `/dev`、禁止 `privileged` |
| `lhm-health-engine` | 非 root 容器用户（UID 10001） | 仅 Docker 内部网络 `:8090` | 无宿主机挂载 | 禁止 IO/硬件采集/SQLite 访问 |
| `lhm-web` | `nginx-unprivileged` 非 root | 宿主机 `:18080 → :8080`（可选 HTTPS） | 无宿主机挂载 | 禁止绕过 API 或推断健康状态 |

关键应用安全控制：
- **认证与会话**：Argon2id 密码哈希、一次性 Bootstrap 令牌（5 次/15m 频控）、`HttpOnly`/`SameSite` Cookie、改密/禁用账号立即吊销全部会话、登录失败限流。
- **权限与敏感数据**：`admin` vs `viewer` RBAC（告警确认、规则管理、配置修改、全局巡检均强制 `admin`）；敏感配置强制 `is_sensitive=1` 脱敏，`PUT /api/v1/config` 禁止写入 `notification_webhook_*` 键。
- **Webhook SSRF 防护**：拦截非 `http/https`、内嵌凭据、回环、云元数据、链路本地、组播与十六进制 IPv4-mapped IPv6，发送前执行 `dns.lookup` 复核并禁用重定向（`redirect: "error"`），合法保留局域网 RFC1918 目标。

---

## 4. 持久化、迁移与灾备架构

- **唯一写者**：仅 `lhm-api` 经 Drizzle ORM 写入 SQLite（WAL 模式、外键开启、`auto_vacuum = INCREMENTAL`）。
- **版本化迁移**：所有表结构变更均通过 `apps/api/drizzle/` 管理（当前 2 个迁移，共 21 张业务表 + 1 张迁移元数据表）。
- **无损运维与备份**：部署/重建前强制执行 `deploy/scripts/backup-sqlite.sh`（在线热备份 + `PRAGMA integrity_check` + `.sha256` 校验），容器升级仅用 `docker compose up -d --build`，严禁 `down -v`。

---

## 5. 不适用与延后边界（N/A & Deferred to v2）

| 领域 | 状态 | 说明 |
| ---- | ---- | ---- |
| Kubernetes / 多节点集群编排 | **N/A** | v1 明确为单主机局域网监控，Docker Compose + systemd 为最简最优部署形态 |
| 独立时序数据库 / 消息队列 | **N/A** | 单机 SQLite WAL + 1m/1h 降采样已提供 >250× 写入余量，避免过度工程化 |
| 多主机远程采集与 IPMI/Redfish | **Deferred (v2)** | 保留在 `ADR-0010`（`proposed`），按 `OQ-002` 本期不实现 |
| Tauri 2 桌面安装包构建分发 | **Deferred (v2)** | `apps/desktop/` 保留脚手架，按 `OQ-001` 纳入 Phase 13 / v2 规划 |
| 公网暴露与自动 ACME 证书续期 | **N/A (v1)** | 按 `ADR-0009` / `OQ-003`，v1 默认受信任局域网 HTTP + 可选本地 HTTPS 模板 |

---

## 6. 关联架构文档索引

- 总体架构与 ADR 映射：[overview.md](overview.md)
- 锁定版本矩阵：[versions.md](versions.md)
- Haskell 健康引擎规格：[health-engine.md](health-engine.md)
- 数据协议与数据库：[../protocol/data-model.md](../protocol/data-model.md)、[../database/schema.md](../database/schema.md)
- API、安全与部署：[../api/api-spec.md](../api/api-spec.md)、[../security/security.md](../security/security.md)、[../deployment/deployment.md](../deployment/deployment.md)

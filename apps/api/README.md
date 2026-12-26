# `apps/api` — Bun + Elysia 业务与持久化 API

> 运行时：Bun + Elysia + Drizzle ORM + SQLite（WAL 模式）｜部署于非 root Docker 容器

## 职责范围
- **唯一 SQLite 业务写入者**：负责 Schema Migration（`drizzle/`）、遥测入库、`(agent_instance_id, sequence)` 去重、1m/1h 重入聚合与过期数据清理。
- **IPC 服务端**：监听宿主机挂载目录 `/run/linux-hardware-monitor/ipc.sock`，接收并按共享协议校验 Rust Agent 上报帧；通过 `agent-ctrl.sock` 按需唤醒 Agent 执行实时巡检。
- **业务与安全**：Argon2id 认证与会话管理、RBAC（`admin` / `viewer`）、敏感配置脱敏、审计日志、REST API、WebSocket 实时增量推送、SSRF 防护 Webhook 通知。
- **分析与告警编排**：按 [ADR-0004](../../docs/decisions/0004-bun-haskell-interface.md) 与 [ADR-0007](../../docs/decisions/0007-alert-responsibility-boundary.md) 调用无状态 Haskell 健康引擎并维护告警生命周期与心跳超时离线检测。

## 目录结构
- `src/app.ts` / `src/index.ts`：应用工厂、全局错误脱敏与定时维护调度入口。
- `src/auth/`：引导初始化、登录频控、密码哈希与会话校验。
- `src/config/env.ts`：环境变量加载与默认值。
- `src/ipc/`：`unixServer.ts`、`processor.ts`、`agentControl.ts`。
- `src/repositories/`：`db.ts`、`schema.ts`、`telemetryRepo.ts`、`aggregationRepo.ts`、`alertRepo.ts`、`authRepo.ts`。
- `src/routes/`：`health.ts`、`auth.ts`、`telemetry.ts`、`alerts.ts`、`extensions.ts`。
- `src/services/`：`healthClient.ts`（调用 Haskell）、`notifier.ts`（Webhook 分发与 SSRF/DNS 防护）。
- `src/websocket/hub.ts`：WebSocket 订阅与增量广播。
- `drizzle/`：SQLite 迁移脚本；`tests/`：6 套件集成与安全回归测试。

## 严格边界（禁止事项）
- **禁止**访问宿主机 `/sys`、`/proc`、`/dev` 或执行硬件采集命令。
- **禁止**绕过 Migration 修改数据库表结构，或删除用户已有数据。
- **禁止**在生产错误响应或日志中泄露密钥、会话凭据或内部栈信息。

## 本地启动与验证命令
- 本地开发启动：`bun --filter @lhm/api dev`（关键环境变量见 `src/config/env.ts` 与 `deploy/docker/.env.example`；首次启动时一次性 Bootstrap 令牌输出于 API 启动日志）
- 类型检查与测试（`CI=true` 确保非交互单次运行）：`CI=true bun run typecheck && CI=true bun run test:api`
- 生成数据库迁移：`bun --filter @lhm/api db:generate`

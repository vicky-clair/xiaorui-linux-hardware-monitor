# SITEMAP — Linux Hardware Monitor (EGM Phase 0 Knowledge Map)

> 生成时间：2026-12-26｜治理模式：EGM Mode B（13 阶段工程治理，区别于 [workflow.md](development/workflow.md) 的开发阶段 0–6）｜环境分级见 [environment.md](development/environment.md)（`L0` = 本地开发机，`L3` = 真实 Debian 13 宿主机）  
> Git 基线：`main` @ `b0ae51e`（与 `origin/main` 同步；已打里程碑 Tag `v0.0.0-phase0` ~ `v0.5.0-phase5`）

---

## 1. 仓库全景与模块职责地图

| 路径 | 语言 / 技术栈 | 职责边界 | 文件数 / 测试文件 | 目录 README 契约 | 实现状态（基于实查） |
| ---- | ------------- | -------- | ----------------: | ---------------- | -------------------- |
| `packages/protocol/` | JSON Schema + TS + Rust + Haskell | 唯一协议事实来源（Schema v1.0–v1.2、共享黄金样例、三端类型绑定与帧编解码） | 43 / 3 | 已有 [packages/protocol/README.md](../packages/protocol/README.md) | **已实现并三端验证** |
| `agents/linux-agent/` | Rust 2024 Workspace (4 crates) | 宿主机原生硬件发现、9 类采集器、分层调度、IPC Unix Socket 客户端、控制口按需巡检 | 31 / 2 | 已有 [agents/linux-agent/README.md](../agents/linux-agent/README.md) | **已实现**（NVMe/独显仅模拟验证） |
| `apps/api/` | Bun + Elysia + Drizzle ORM + SQLite | 唯一 SQLite 写入者、IPC 接收与去重、认证/RBAC、REST/WS、聚合与保留、Webhook 分发 | 41 / 6 | 已有 [apps/api/README.md](../apps/api/README.md) | **已实现并 L3 实测** |
| `apps/web/` | React 19 + TypeScript + Vite 6 + ECharts 5 | 16 视图控制台、6 主题、三语国际化、分组导航/抽屉、URL Hash 路由、绝不推断健康 | 28 / 1 | 已有 [apps/web/README.md](../apps/web/README.md) | **已实现并 L0 实测**（最新 UI 升级待部署 L3） |
| `core/health-engine/` | Haskell + Cabal (GHC 9.10) | 纯计算无状态健康分析与告警状态机 HTTP 服务（10 模块，零 IO/零 SQLite） | 15 / 1 | 已有 [core/health-engine/README.md](../core/health-engine/README.md) | **已实现并含 H-1 黄金端到端测试** |
| `apps/desktop/` | Tauri 2 脚手架 | 桌面客户端外壳配置（`tauri.conf.json` + `main.rs` 231 B） | 5 / 0 | 已有 [apps/desktop/README.md](../apps/desktop/README.md) | **仅脚手架，未构建打包实测** |
| `deploy/` | Docker Compose + Nginx + systemd + Shell | 非 root 三容器栈、systemd 最小权限单元、SQLite 在线备份/恢复脚本、HTTPS 模板 | 15 / 0 | 已有 [deploy/README.md](../deploy/README.md) + `systemd/README.md` | **已实现并 L3 常驻运行**（HTTPS 仅模板校验） |
| `scripts/` | PowerShell + Bash | `ci.ps1`、`ci.sh`、`sync-to-l3.ps1` 一键校验与同步脚本 | 3 / 0 | 已有 [scripts/README.md](../scripts/README.md) | **已实现** |
| `tests/` | 占位目录结构 | `fixtures/`、`hardware-simulation/`、`integration/`、`protocol/` 当前仅 `.gitkeep` | 5 / 0 实测用例 | 已有 [tests/README.md](../tests/README.md) | **空壳占位**（实际测试分布在各子模块内） |
| `.github/workflows/` | GitHub Actions | `ci.yml` 持续集成工作流 | 1 / 0 | N/A | **已配置** |

---

## 2. 规范、架构决策（ADR）与文档索引

- **代理与工程规范**：[AGENTS.md](../AGENTS.md)（v2.0.0，含 UI/UX Design Requirements）、[GEMINI.md](../GEMINI.md)、[docs/status.md](status.md)、[docs/DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md)
- **架构与技术文档**：
  - [docs/architecture/system-architecture.md](architecture/system-architecture.md) / [overview.md](architecture/overview.md) / [versions.md](architecture/versions.md) / [health-engine.md](architecture/health-engine.md)
  - [docs/protocol/data-model.md](protocol/data-model.md) / [docs/api/api-spec.md](api/api-spec.md) / [docs/api/error-codes.md](api/error-codes.md)
  - [docs/collectors/hardware-scope.md](collectors/hardware-scope.md) / [docs/database/schema.md](database/schema.md) / [docs/web/ui-spec.md](web/ui-spec.md)
  - [docs/security/security.md](security/security.md) / [docs/testing/testing.md](testing/testing.md)
  - [docs/deployment/deployment.md](deployment/deployment.md) / [usb-hdd-optimization.md](deployment/usb-hdd-optimization.md)
  - [docs/development/environment.md](development/environment.md) / [workflow.md](development/workflow.md)
- **ADR 决策状态**（见 [docs/decisions/README.md](decisions/README.md)）：
  - `accepted`（9 份）：`0001` 版本矩阵、`0002` 开发环境、`0003` Agent↔API IPC、`0004` Bun↔Haskell、`0005` 协议单一事实来源、`0006` Agent 权限模型、`0007` 告警职责划分、`0008` Rust crate 划分、`0009` 局域网部署与可选 HTTPS。
  - `proposed`（1 份，未实现代码）：`0010` 多主机传输与 IPMI/Redfish 扩展。

---

## 3. 真实实现 vs. 未实现 / 未验证边界（防幻觉台账）

| 能力项 | 真实状态 | 证据 / 说明 |
| ------ | -------- | ----------- |
| 核心监控全链路（Rust Agent → UDS → Bun API → SQLite → Haskell → React） | **已实现并 L3 实机运行** | Debian 13.6 实机常驻运行，非 root 容器与 systemd 托管 |
| 三端协议黄金样例与 Haskell 行为一致性（H-1） | **已实现并闭环验证** | `packages/protocol/examples/` 三端校验 + `core/health-engine/test/Main.hs` 强断言 |
| 6 主题 + 三语 + UI/UX 分组导航/抽屉/Hash 路由 | **已实现并 L0 验证** | `apps/web/src/App.test.tsx` 8/8 通过；最新 `b0ae51e` 尚未部署至 L3 |
| NVMe / NVIDIA GPU / AMD GPU 采集器 | **仅模拟验证** | L3 实机为 Intel N5095A + SATA/USB 盘，无真实 NVMe/独显硬件验证 |
| Tauri 2 桌面客户端（`apps/desktop/`） | **仅脚手架（未构建）** | 仅含配置与最小 `main.rs`，未在桌面工具链打包实测 |
| 顶层 `tests/` 跨模块集成套件与脱敏夹具 | **未填充（仅 `.gitkeep`）** | 当前单测/集成测试分散在各模块 `tests/` 中 |
| 7 天连续长期运行稳定性与 HTTPS 压测 | **未验证** | 需线上持续观测与压测验证 |
| ADR-0010 多主机传输与 IPMI/Redfish | **未实现（Proposed）** | 严格遵守 ADR 批准前不实现规则 |

---

## 4. Phase 0 基线校验记录（L0 Windows，只读非破坏）

| 检查项 | 命令 | 结果 | 详情 |
| ------ | ---- | ---- | ---- |
| TypeScript 类型检查（含测试文件） | `CI=true bun run typecheck` | **Passed** | `@lhm/protocol`、`@lhm/api`、`@lhm/web` 退出码 `0`；各 `tsconfig.json` 均已包含 `tests/**/*.ts` / `src/**/*.tsx` |
| Bun 全量测试（Protocol + API + Web） | `CI=true bun test` | **Passed** | **42/42 通过，274 assertions**（API 6 文件 12 用例、Web 1 文件 8 用例、Protocol 1 文件 22 用例） |
| Rust 工作区测试（L0） | `cargo test --workspace` | **Not Run（本轮未重复触发）** | 本地 `target/` 已按用户指令轻量清理；前序 `16d8fd0` 在 L0(15/15) 与 L3(16/16) 已通过，且本次 `b0ae51e` 未改 Rust 代码 |
| Haskell 引擎与协议测试（L0） | `cabal test all` | **Not Run（本轮未重复触发）** | 本地 `dist-newstyle/` 已按用户指令轻量清理；前序 `16d8fd0` 已通过，且本次 `b0ae51e` 未改 Haskell 代码 |
| 外部未跟踪文件核查 | `git status --short` | **Archived** | 根目录原 `AUDIT_REPORT.md` 已按 `OQ-006` 归档至 [docs/audits/2026-11-25-external-audit-report.md](audits/2026-11-25-external-audit-report.md) |

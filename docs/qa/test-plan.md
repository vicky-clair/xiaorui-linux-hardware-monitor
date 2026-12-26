# 质量保证测试计划（EGM Mode B — Phase 9 Test Plan）

> 版本基线：`main` @ `fa575b6`｜环境分级见 [docs/development/environment.md](../development/environment.md)（`L0` = 本地开发机，`L3` = 真实 Debian 13.6 宿主机）  
> 核心红线：所有自动化测试均强制 `CI=true` 非交互执行；严禁直接对生产 SQLite 执行破坏性迁移或清空操作。

---

## 1. 测试分层与覆盖目标

| 测试层 | 执行环境 | 验证范围 | 工具 / 命令 |
| ------ | :------: | -------- | ----------- |
| **静态类型与代码规范** | L0 / L3 | TS 严格类型检查（含全部 `tests/**/*.ts`）、Rust `fmt` & `clippy -D warnings`、Haskell `-Wall` | `CI=true bun run typecheck`、`cargo fmt --check`、`cargo clippy`、`cabal build all` |
| **跨语言共享协议校验** | L0 / L3 | JSON Schema Draft 2020-12 全部 14 份有效 + 5 份无效黄金样例、128-bit 十进制整数字符串、4B BE IPC 分帧与 1 MiB 上限 | `CI=true bun run test:protocol`、`cargo test -p lhm-protocol`、`cabal test lhm-protocol-test` |
| **Bun API 业务与安全回归** | L0 / L3 | Argon2id 登录、Bootstrap 频控、RBAC、改密吊销会话、IPC 去重、SQLite 重开持久性 + 增量回收、12h 模式分析窗口 + 单飞 + 3 次失败熔断、Webhook SSRF/DNS 防护 + 2 次有界重试 + 诊断落库、手动巡检防抖取消 | `CI=true bun run test:api` |
| **React Web 展示与无障碍回归** | L0 | `null` vs `0` 不变式、ECharts `connectNulls=false`、6 主题折线色板、三语本地化、分组导航 16 视图全覆盖、URL Hash 路由、骨架屏 `aria-busy`、Vite 生产构建 | `CI=true bun run test:web && bun run build:web` |
| **Rust 采集器与 IPC 模拟/实机** | L0 / L3 | 9 类采集器 mock sysfs 模拟、白名单命令拒绝、单采集器 panic 隔离、有界队列淘汰诊断；L3 额外包含真实 Linux Unix Domain Socket 往返测试 | `cargo test --workspace` |
| **Haskell 纯函数与黄金闭环** | L0 / L3 | 阈值优先级、全局规则 `threshold_source`、`OpLt` 多风扇 0 RPM、H-1 黄金样例端到端强一致 | `cabal test lhm-health-engine-test` |
| **L3 实机端到端与灾备验收** | L3（Phase 11 统一部署时执行） | `backup-sqlite.sh` 容器内 fail-closed 热备、`read_only: true` 三容器健康检查、零用户数据丢失行数比对、实机 `SCAN`、7 天连续运行观测 | 见 [docs/deployment/deployment.md](../deployment/deployment.md) |

---

## 2. 脱敏硬件测试夹具（`OQ-004`）
- 已在 [tests/fixtures/l3-debian13-n5095a-sanitized.json](../../tests/fixtures/l3-debian13-n5095a-sanitized.json) 沉淀基于真实 L3 Debian 13.6（Intel N5095A + SATA SSD + USB HDD + PCI 网卡）的脱敏遥测快照（零序列号/IP/凭据，保留 `standby` 盘 `value: null` + `quality: missing` 样本）。

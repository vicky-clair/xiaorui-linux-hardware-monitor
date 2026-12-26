# 架构与文档漂移检查报告（EGM Mode B — Phase 12）

> 审查日期：2026-12-26｜代码与部署基线：`main` @ `048f145`（已在 L3 `192.168.9.165:18080` 无损部署并通过用户实机测试）  
> 纪律声明：本阶段严格零源码修改；所有核查项按 EGM 标准分类为 `Approved Change` / `Unapproved Drift` / `Documentation Drift` / `Implementation Gap` / `Unverified`。

---

## 一、总体结论

- **未批准架构漂移（`Unapproved Drift`）**：**0 项**。四语言职责边界（Rust / Bun / Haskell / React）、唯一 SQLite 写者、全非 root `read_only: true` 容器、零特权/零 host network、以及 `ADR-0010` 未提前实现红线均 100% 守住。
- **已批准并实机验证的变更（`Approved Change`）**：6 大项全部落地并通过 L0 + L3 实测与用户验收。
- **轻微文档漂移（`Documentation Drift`）**：2 项（目录树与旧日期滞后，无架构冲突）。
- **已登记的实现缺口（`Implementation Gap`）**：2 大项（Phase 10 剩余非阻断项与 v2 延后项，均已转入 Phase 13）。
- **诚实未验证项（`Unverified`）**：3 项（无对应物理硬件或需长周期观测）。

---

## 二、逐项漂移核查表

| 核查域 | 分类 | 核查证据 | 说明 |
| ------ | :--: | -------- | ---- |
| 技术栈锁定与四语言边界（`AGENTS.md §3–4`） | **Approved Change** | `package.json`、`Cargo.toml`、`cabal.project`、`apps/web/package.json` | 零新增重型框架、零锁文件非计划升级，Rust/Haskell 零 SQLite 引用，前端零健康推断 |
| UI/UX 升级（`b0ae51e`）与 Phase 10 前端热修（`048f145`） | **Approved Change** | `apps/web/src/{App,styles.css,components/*,pages/*}` | 分组导航、移动端抽屉、Hash 路由、6 主题、Skip Link、Tooltip 转义均已 L0 + L3 用户实测通过 |
| `M0`~`M2` 可靠性加固与 Phase 10 阻断热修 | **Approved Change** | `healthClient.ts`、`unixServer.ts`、`notifier.ts`、`aggregationRepo.ts`、`client.rs`、`Engine.hs`、`Main.hs`、`docker-compose.yml`、`backup-sqlite.sh` | 全部三容器 `ReadonlyRootfs=true`、`uid=101` tmpfs、fail-closed 热备、严格递增 IPC 序号与 `(sensor_id, metric)` 分组均已实测通过 |
| `ADR-0001`~`ADR-0009`（`accepted`）与 `ADR-0010`（`proposed`） | **Approved Change** | `docs/decisions/0001..0010` | `ADR-0003`（12h 模式语义）与 `ADR-0006`（`0770` 目录权限）已修订对齐；`ADR-0010` 严格零代码实现 |
| `AGENTS.md §6` 目录地图 | **Documentation Drift** | `AGENTS.md:82-98` vs 实际根与 `docs/` 子目录 | 根目录新增 `PROJECT-STATUS.md` 与 `docs/{audits,qa,release,requirements,research}/` 尚未补入 §6 树形图（§9 索引已包含），可在后续文档维护中顺手同步 |
| `docs/status.md` 更新日期与阶段 6 记录 | **Documentation Drift** | `docs/status.md:7-8` | 原记录日期停留在 `2026-11-22`，本轮收尾同步更新至 `2026-12-26` 以反映 UI/UX 与 Phase 11 L3 验收实况 |
| Phase 10 剩余非阻断 Medium/Low 项（`CQ-M-004`~`011`、`CQ-L-001`~`007`） | **Implementation Gap** | `docs/audits/code-quality-report.md` | 不阻断 v1 生产运行，已全数结构化转入 Phase 13 `v1.1 / v2.0` 缺陷修复池 |
| Tauri 2 桌面端打包与 ADR-0010 多主机/IPMI | **Implementation Gap（Deferred v2）** | `apps/desktop/`、`docs/decisions/0010-*`、`OQ-001/002` | 按项目所有者 Phase 1 正式裁决延后至 v2，已转入 Phase 13 RFC 提案 |
| NVMe / NVIDIA / AMD 独显真实硬件采集 | **Unverified** | `docs/qa/known-issues.md` (`KI-001`) | L3 宿主机无 NVMe 与独显，当前仅模拟测试覆盖 |
| 7 天连续生产运行稳定性（`048f145` 部署后） | **Unverified** | `docs/qa/known-issues.md` (`KI-003`) | 前序版本已连续稳定运行 31 天（11-25→12-26）；新版本 `048f145` 自 2026-12-26 起重新计入 7 天观测窗口 |
| 可选 HTTPS 叠加模板（`docker-compose.https.yml`）实机运行 | **Unverified** | `OQ-003`、`deploy/docker/docker-compose.https.yml` | 已补齐 `uid=101` `/etc/nginx/conf.d` tmpfs，按 `OQ-003` 保持可选未默认启用 |

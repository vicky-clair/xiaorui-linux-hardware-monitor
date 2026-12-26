# PROJECT-STATUS — Linux Hardware Monitor

> 更新日期：2026-12-26｜代码基线：`main` @ `b0ae51e`（与 `origin/main` 同步）  
> 本文件为 **EGM Mode B（13 阶段治理）** 总控看板；项目工程开发阶段（阶段 0–6）验收记录见 [docs/status.md](docs/status.md)。

---

## 1. EGM Mode B 治理进度

| Phase | 名称 | 状态 | 核心交付物 |
| :---: | ---- | ---- | ---------- |
| Phase 0 | 知识地图与模块契约 | **Completed** | [docs/SITEMAP.md](docs/SITEMAP.md) + 全部模块 `README.md` |
| Phase 1 | 正式需求基线 | **Completed** | [docs/requirements/requirements-analysis.md](docs/requirements/requirements-analysis.md)、[feature-list.md](docs/requirements/feature-list.md)、[open-questions.md](docs/requirements/open-questions.md)（`OQ-001`~`007` 全部 `Resolved`） |
| Phase 2 | 技术调研与风险台账 | **Completed** | [docs/research/technology-research.md](docs/research/technology-research.md)、[technology-comparison.md](docs/research/technology-comparison.md)、[technical-risks.md](docs/research/technical-risks.md) |
| Phase 3 | 正式系统架构规格 | **Completed** | [docs/architecture/system-architecture.md](docs/architecture/system-architecture.md)、[overview.md](docs/architecture/overview.md) |
| Phase 4 | 独立 Goldfish 架构审查 | **Completed** | [docs/audits/goldfish-architecture-review.md](docs/audits/goldfish-architecture-review.md)（4 路只读子代理，22 项去重发现） |
| Phase 5 | 问题裁决与基线收敛 | **Completed** | [docs/audits/review-resolution.md](docs/audits/review-resolution.md)（8 Resolved / 11 Accepted / 3 Deferred）、本文件 |
| Phase 6 | 研发路线图与任务拆解 | **Completed** | [docs/development/milestones.md](docs/development/milestones.md)、[development-roadmap.md](docs/development/development-roadmap.md)、[task-breakdown.md](docs/development/task-breakdown.md)（`M0`~`M2`，`TASK-001`~`008` + 隔离 `TASK-OPT-001`~`003`） |
| Phase 7 | 代理工程规范核验 | **Completed（待门控确认）** | [AGENTS.md](AGENTS.md) 已补齐 §12 代理协作与 EGM 治理规则及文档索引（保持 < 15 KB） |
| Phase 8 | 受控里程碑执行（`M0` → `M1` → `M2`） | **Completed** | `M0`（`TASK-001`~`003`）、`M1`（`TASK-004`~`006`）、`M2`（`TASK-007`~`008`）全部落地并通过 L0 回归验证（19 Resolved / 0 Accepted / 3 Deferred） |
| Phase 9 | 质量保证与 QA 报告 | **Completed** | [docs/qa/test-plan.md](docs/qa/test-plan.md)、[test-report.md](docs/qa/test-report.md)（L0 5/5 全栈 CI 通过）、[known-issues.md](docs/qa/known-issues.md)、[tests/fixtures/l3-debian13-n5095a-sanitized.json](tests/fixtures/l3-debian13-n5095a-sanitized.json) |
| Phase 10 | 独立 15 维代码质量审查与阻塞热修 | **Completed（阻断项已清零）** | [docs/audits/code-quality-report.md](docs/audits/code-quality-report.md)；已修复 3 Critical（`CQ-C-001`~`003`）+ 7 High（`CQ-H-001`~`007`）+ 3 前端 Medium（`CQ-M-001`~`003`）并通过 L0 五栈 CI |
| Phase 11 | 发布准入与 L3 统一无损部署 | **Completed（GO — L3 实机验收全绿）** | [docs/release/release-checklist.md](docs/release/release-checklist.md)、[release-notes.md](docs/release/release-notes.md)、[deployment-guide.md](docs/release/deployment-guide.md)；已推送 `048f145` 并完成 `192.168.9.165:18080` 无损部署与用户实机测试通过 |
| Phase 12 | 架构与文档漂移检查 | **Completed** | [docs/audits/architecture-drift-report.md](docs/audits/architecture-drift-report.md)（**0 项未批准架构漂移**，2 项轻微文档同步已登记） |
| Phase 13 | 下一版本迭代规划（`v1.1` / `v2.0`） | **Completed** | [docs/requirements/next-version-requirements.md](docs/requirements/next-version-requirements.md)、[docs/development/next-version-plan.md](docs/development/next-version-plan.md)（清晰隔离 Bug Fixes / Enhancements / RFC 提案） |

---

## 2. Phase 8 加固完成状态（11/11 全部转 `Resolved`）

- **已完成（`M0` + `M1` + `M2`）**：`GF-ARCH-001`、`002`、`003`、`004`、`008`、`009`、`010`、`011`、`013`、`019`、`022` 全部落地并通过 L0 全量回归。
- **延后池（v2，`TASK-OPT-*`，严格未执行）**：`GF-ARCH-012`、`017`、`018`、`OQ-001`（Tauri 2 打包）、`OQ-002`（ADR-0010 多主机/IPMI）。

---

## 3. 验证与部署边界（诚实基线）

- **L0（本地 Windows）**：`CI=true bun run typecheck` 通过、`CI=true bun test` 42/42 通过（274 断言）、Web 生产构建通过。
- **L3（Debian 13.6 实机 `192.168.9.165:18080`）**：当前稳定运行 `16d8fd0`；UI/UX 升级（`b0ae51e`）及 Phase 8 后续加固将在完成全部测试后统一无损部署（先热备 SQLite，零用户数据丢失）。
- **明确未验证/延后项**：NVMe/NVIDIA/AMD 独显（仅模拟验证）、7 天连续运行观测（部署后启动）、Tauri 2 桌面端打包与 ADR-0010 多主机/IPMI（已按 `OQ-001`/`OQ-002` 延后至 v2）。

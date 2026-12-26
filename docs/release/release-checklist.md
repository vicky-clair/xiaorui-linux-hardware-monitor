# 发布准入检查清单（EGM Mode B — Phase 11 Release Checklist）

> 评估日期：2026-12-26｜目标版本：`v1.0.0-rc1`（单机 Debian 13 局域网生产版）  
> 结论：**CONDITIONAL GO（条件放行：L0 全栈与阻塞热修已全绿，完成本轮 L3 统一无损部署实机验收后即正式运行，随后启动 7 天连续稳定性观测）**

---

## 13 项发布准入核查表

| # | 检查项 | 状态 | 实证依据 |
| :-: | ------ | :--: | -------- |
| 1 | 需求基线与待决问题全部收敛 | **PASS** | [requirements-analysis.md](../requirements/requirements-analysis.md)、[open-questions.md](../requirements/open-questions.md)（`OQ-001`~`007` 全部 `Resolved`） |
| 2 | 架构规格与 ADR 全部对齐（无未批准实现） | **PASS** | [system-architecture.md](../architecture/system-architecture.md)、`ADR-0001`~`0009` `accepted`、`ADR-0010` 保持 `proposed` 未实现 |
| 3 | Phase 4 架构审查发现全部处置 | **PASS** | [review-resolution.md](../audits/review-resolution.md)（19 Resolved / 0 Accepted / 3 Deferred） |
| 4 | Phase 10 代码质量 Critical/High 阻断项清零 | **PASS** | [code-quality-report.md](../audits/code-quality-report.md)：3 Critical + 7 High + 3 前端 Medium 全部修复并回归通过 |
| 5 | 全栈类型检查（含测试文件） | **PASS** | `CI=true bun run typecheck` 3/3 通过 |
| 6 | 跨语言协议与黄金样例三端一致 | **PASS** | TS 22/22 + Rust 4/4 + Haskell `lhm-protocol-test` + `lhm-health-engine-test`（含 H-1 端到端强一致）全通过 |
| 7 | API / Web / Rust / Haskell 自动化测试全绿 | **PASS** | `CI=true pwsh -File scripts/ci.ps1` 5/5 阶段全通过（总耗时 44s，0 Failed） |
| 8 | 安全基线与最小权限合规 | **PASS** | 全非 root 容器、三容器全启用 `read_only: true` + `cap_drop: ALL`、`no-new-privileges`、无 `privileged`/`host`/`docker.sock`、反伪造 IP、SSRF 防护 |
| 9 | 开源许可证与依赖锁定合规 | **PASS** | [technology-research.md](../research/technology-research.md)（全宽松许可证，锁文件与镜像 Digest 完整锁定） |
| 10 | 数据无损迁移与热备恢复机制就绪 | **PASS** | Drizzle 2 个兼容迁移；新版 `backup-sqlite.sh` 写持久化卷临时文件 + 容器内 `bun:sqlite` fail-closed `integrity_check` + `trap` 清理 |
| 11 | 已知问题与未验证硬件诚实披露 | **PASS** | [known-issues.md](../qa/known-issues.md)（已披露 NVMe/独显仅模拟验证、7 天连续运行待观测、v2 延后项） |
| 12 | L3 实机统一无损部署与端到端验证 | **PASS（2026-12-26 L3 实测）** | 三容器全部 `ReadonlyRootfs=true` 且 `healthy`；新版 fail-closed 热备 `integrity=ok`（0 残留）；用户与历史数据零丢失；`SCAN`、畸形 Cookie 401、Haskell 黄金 `deepEquals=true` 全部通过 |
| 13 | 7 天连续生产稳定性观测 | **TRACKED POST-DEPLOY** | 按 `OQ-005` 在本轮 L3 统一部署后连续观测 7 天并归档记录 |

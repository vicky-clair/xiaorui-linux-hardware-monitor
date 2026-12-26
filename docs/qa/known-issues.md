# 已知问题与验证边界清单（EGM Mode B — Phase 9 Known Issues）

> 更新日期：2026-12-26｜遵循 `AGENTS.md §2` 事实诚实红线：所有未在真实硬件或生产容器实测的项均在此显式披露。

| 编号 | 类别 | 问题描述 | 影响范围 | 当前状态 / 缓解措施 |
| ---- | ---- | -------- | -------- | ------------------- |
| `KI-001` | 硬件验证缺口 | **NVMe / NVIDIA GPU / AMD GPU 采集器仅经模拟验证**（L3 实体机为 Intel N5095A + SATA SSD + USB HDD，无真实 NVMe 或独显） | 仅影响配备 NVMe/独显的主机 | 已在 `agent-collectors/tests/hardware_simulation.rs` 覆盖，NVML 动态加载防崩溃；真实硬件到位后补测 |
| `KI-002` | 待统一部署实测 | **UI/UX 升级（`b0ae51e`）与 `M0`~`M2` 加固（`fa575b6`，含 `api`/`web` `read_only: true` + `tmpfs` 与容器内 fail-closed `backup-sqlite.sh`）尚未部署至 L3** | 远程 `192.168.9.165:18080` 当前仍运行 `16d8fd0` | 待 Phase 10 代码审查通过后，在 Phase 11 统一无损部署并实机验收 |
| `KI-003` | 长期运行实测 | **7 天连续运行稳定性测试尚未完成**（`OQ-005` / `RISK-002`） | 生产长周期 SQLite WAL 与容器内存曲线 | 待 Phase 11 统一部署完成后启动连续 7 天实机观测并回填记录 |
| `KI-004` | 安全边界 | **Webhook 极端低 TTL DNS Rebinding 窗口**（`RISK-004`） | 仅在用户主动配置不可信公网恶意域名为 Webhook 时存在理论窗口 | 已阻断回环/云元数据/IPv4-mapped IPv6/重定向并在 `fetch` 前 `dns.lookup`；建议仅在受信任内网 DNS 环境配置 |
| `KI-005` | 依赖安全扫描 | **CI 尚未集成自动化 `bun audit` / `cargo audit` CVE 扫描与 SBOM 导出**（`RISK-010`） | 传递依赖安全通告发现延迟 | 已通过 `bun.lock`、`Cargo.lock`、`cabal.project.freeze` 与 Docker Digest 强锁定 |
| `KI-006` | v2 延后项 | **Tauri 2 桌面端打包（`OQ-001`）、ADR-0010 多主机/IPMI（`OQ-002`）与局域网 HTTPS 实机启用（`OQ-003`）** | 不影响 v1 单机局域网核心监控 | 已正式延后至 Phase 13 / v2 或作为可选模板保留 |

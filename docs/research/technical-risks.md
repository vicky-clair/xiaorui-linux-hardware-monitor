# 技术风险台账（EGM Phase 2 — Technical Risks）

> 状态：Phase 2 产出（基于代码实查与 L0/L3 实测证据）｜等级定义：`High` / `Medium` / `Low`

| 风险 ID | 类别 | 风险描述 | 可能性 | 影响 | 当前缓解措施 | 验证状态 | 后续跟踪阶段 |
| ------- | ---- | -------- | :----: | :--: | ------------ | -------- | ------------ |
| `RISK-001` | 硬件覆盖 | **NVMe / NVIDIA / AMD 独显采集器仅经模拟测试**，在真实内核驱动差异、权限边界或 NVML ABI 变更下可能出现字段解析异常 | 中 | 中 | `agent-collectors` 全量单测与 `hardware_simulation` 覆盖；NVML 动态加载防崩溃；解析失败降级上报诊断而非退出 | **Unverified**（缺真实硬件） | Phase 9 QA / 真实硬件到位后验证 |
| `RISK-002` | 长期稳定性 | **7 天连续运行稳定性尚未实测**：SQLite WAL 增长、12h 定时维护与清理任务、WebSocket 长连接重连及容器内存曲线需真实长周期检验 | 中 | 高 | 已实现全表分批保留清理（`aggregationRepo.pruneExpired`）与在线热备份脚本；L3 三容器初始内存 ~69.7 MiB | **Unverified** | Phase 9 / Phase 11（`OQ-005`） |
| `RISK-003` | 部署同步 | **最新 UI/UX 升级（`b0ae51e`）尚未部署到 L3**，移动端抽屉、6 主题对比度与真实浏览器渲染尚未在实机端到端验收 | 低 | 中 | L0 类型检查、`test:web`（8/8，97 断言）与 Vite 生产构建已通过 | **Partially Verified**（仅 L0） | 本次测试完成后的统一部署 |
| `RISK-004` | 安全边界 | **Webhook DNS Rebinding 极低 TTL 窗口**：发送前已执行 `dns.lookup` 拦截回环/云元数据/IPv4-mapped IPv6，但极端恶意外部 DNS 仍可能在解析与 `fetch` 间切换记录 | 低 | 中 | 默认仅面向受信任局域网部署，强制 5s 超时、禁止重定向（`redirect: "error"`）、阻断非 HTTP(S) 与内嵌凭据 | **Partially Verified**（L0 单测） | Phase 4 / Phase 10 安全复核 |
| `RISK-005` | 安全边界 | **IPC Unix Socket 仅依赖 Linux DAC 权限（`0770`）无应用层 Token/`SO_PEERCRED`** | 低 | 中 | 当前为单主机可信边界，`/run/linux-hardware-monitor` 仅挂载给 `lhm-api` 容器且不暴露网络 | **Verified**（单主机满足需求） | 若引入多租户宿主机时再升级 |
| `RISK-006` | 测试资产 | **顶层 `tests/fixtures/` 为空壳**，缺少脱敏真实 L3 硬件采集样本夹具，导致回归测试偏重手工构造数据 | 中 | 低 | 子模块已有 42 项 JS/TS + 16 项 Rust + Haskell 测试 | **Verified**（现状确认） | Phase 9 QA（`OQ-004`） |
| `RISK-007` | 构建耗时 | **Haskell 镜像在低功耗 CPU（Intel N5095A）上冷构建耗时较长（~7–8 分钟）**；清理 Docker BuildKit 缓存后会失去层加速 | 中 | 低 | `Dockerfile.health-engine` 已拆分依赖构建层与源码编译层，且已通过 `cabal.project.freeze` 锁依赖 | **Verified**（L3 实测） | 运维文档提示慎清 BuildKit 缓存 |
| `RISK-008` | 协议演进 | **手工维护三端协议绑定存在漂移风险**（如此前曾出现 H-1 黄金样例漂移） | 低 | 高 | 已在 `core/health-engine/test/Main.hs` 接入 H-1 真实引擎端到端强断言，三端 CI 共享黄金夹具 | **Verified**（L0 + L3 实测） | Phase 12 漂移检查持续监控 |
| `RISK-009` | 桌面端范围 | **`apps/desktop`（Tauri 2）尚未完成实际编译打包**，WebView2/Cookie/CORS/Origin 交互仅做了服务端配置预留 | 中 | 低 | 已按 `OQ-001` 正式确认延后至 v2（Phase 13），不阻塞 v1 交付 | **Unverified**（已延后） | Phase 13 下一版本规划 |
| `RISK-010` | 外部依赖 | **缺少自动化依赖安全扫描（CVE / SBOM）流程**：当前 L0/L3 CI 未集成 `bun audit` / `cargo audit` | 中 | 中 | 已锁定 `bun.lock`、`Cargo.lock`、`cabal.project.freeze` 与 Docker 镜像 Digest | **Unverified** | Phase 9 QA / Phase 11 发布准入 |

# 下一版本迭代执行计划（EGM Mode B — Phase 13 Next-Version Plan）

> 对应需求池：[docs/requirements/next-version-requirements.md](../requirements/next-version-requirements.md)  
> 执行原则：继续沿用 EGM 里程碑门控纪律，每版本拆分为独立可验证的短迭代；所有 `RFC-*` 在 ADR 批准前严禁提前编码。

---

## 迭代路线图

```mermaid
flowchart LR
    V10["v1.0.0-rc1（当前 L3 运行中）\n7 天稳定性观测 (V2-ENH-004)"] --> V11A["v1.1.0 — 迭代 1\nV2-BUG-001..007 遗留缺陷清零"]
    V11A --> V11B["v1.1.0 — 迭代 2\nV2-ENH-001..002 审计扫描与测试补盲"]
    V11B --> RFC["v2.0.0 架构评审门控\n审批 RFC-001..004 / ADR-0010"]
    RFC --> V20["v2.0.0 实施\n多主机 / IPMI-Redfish / Tauri 2"]
```

---

## 阶段排期与门控

### 1. 近期观察期（当前 → +7 天）：`v1.0.0` 正式定版
- **目标**：完成 `V2-ENH-004`（观测 L3 `192.168.9.165` 连续运行 7 天的内存、CPU、SQLite 体积、自动清理与 `lhm-agent` 状态）。
- **产出**：在 `docs/qa/` 追加 7 天稳定性观测记录；由项目所有者正式验收阶段 6 并打 `v1.0.0` 正式 Tag。

### 2. `v1.1.0`（质量与可观测性精进版，零架构破坏）
- **M-v1.1-1（缺陷清零）**：落地 `V2-BUG-001`~`V2-BUG-007`（前端防竞态、SQLite 会话/重放清理、Rust 退避与 `Standby` 同步、Haskell `DeviceOffline`、原子恢复脚本），补全对应回归测试。
- **M-v1.1-2（安全扫描与测试补盲）**：落地 `V2-ENH-001`（`bun audit` / `cargo audit`）与 `V2-ENH-002`（补齐 `startUnixIpcServer`、`Main.hs`、`host.rs`、`PATCH/DELETE` 路由测试）。
- **验证门控**：L0 + L3 全量 CI 全绿，热备后无损部署至 L3。

### 3. `v2.0.0`（扩展版，需架构审批门控）
- **准入条件**：由项目所有者逐一审批 `RFC-001`（`ADR-0010` 多主机与 IPMI/Redfish）、`RFC-002`（Tauri 2 桌面安装包）、`RFC-003`（单 Socket 控制帧收敛）与 `RFC-004`（高频物化表），未批准项继续保持隔离不实现。

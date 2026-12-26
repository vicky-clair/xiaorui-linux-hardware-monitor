# 治理加固里程碑定义（EGM Mode B — Phase 6 Milestones）

> 来源：[docs/audits/review-resolution.md](../audits/review-resolution.md)（11 项 `Accepted` 发现）  
> 执行纪律：严格遵守**单里程碑门控**（`M0` 完成并全量验证后必须暂停，经项目所有者批准再进入 `M1`，以此类推）；严禁未经批准执行 `TASK-OPT-*`。

| 里程碑 | 目标主题 | 包含任务 | 对应审查发现 | 退出门控（Exit Criteria） |
| :----: | -------- | -------- | ------------ | ------------------------- |
| **`M0`** | **核心可靠性与数据完整性** | `TASK-001`、`TASK-002`、`TASK-003` | `GF-ARCH-001`、`002`、`003` | 12h 模式健康分析不再因 15m 窗口误报 `unknown`；SQLite 清理后触发增量回收且热备脚本 fail-closed；`runCycle` 具备单飞+熔断、Haskell 具备并发上限+读超时+错误日志；L0 全量 CI（含新增失败路径单测）全部 `Passed` |
| **`M1`** | **IPC 健壮性、容器只读隔离与优雅停机** | `TASK-004`、`TASK-005`、`TASK-006` | `GF-ARCH-004`、`008`、`009`、`010`、`019` | IPC 服务端落地连接上限/空闲超时/背压；Compose 默认移除 `tauri://`、`api`/`web` 启用 `read_only: true` + `tmpfs`、healthcheck 补 `start_interval: 5s`；停机异步排空且巡检不再双触发；L0 CI 全绿 |
| **`M2`** | **可观测性与细节收口** | `TASK-007`、`TASK-008` | `GF-ARCH-011`、`013`、`022` | Webhook 失败落库限频诊断并支持最多 2 次有界重试；清理日志覆盖全部 7 张保留表；`index.ts` 注释同步；L0 全量 CI 全绿，准备进入 Phase 9 QA 与统一 L3 无损部署 |
| **`OPT`** | **隔离的未批准/延后池（v2）** | `TASK-OPT-001`~`003` | `GF-ARCH-012`、`018`、`OQ-001/002` | **禁止在当前 v1 周期内执行**，仅在 Phase 13 规划并获正式批准后启用 |

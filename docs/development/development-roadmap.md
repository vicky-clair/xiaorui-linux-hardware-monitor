# 研发路线图与依赖关系（EGM Mode B — Phase 6 Roadmap）

> 本路线图覆盖从当前基线（`main` @ `b0ae51e`）到 v1 正式发布准入（Phase 11）与 v2 规划（Phase 13）的完整受控演进路径。

```mermaid
flowchart LR
    P6["Phase 6\n路线图与任务拆解"] --> P7["Phase 7\nAGENTS.md 规范核验"]
    P7 --> M0["Phase 8 — M0\nTASK-001..003\n分析窗口/SQLite回收/单飞与超时"]
    M0 --> M1["Phase 8 — M1\nTASK-004..006\nIPC上限/容器只读/优雅停机"]
    M1 --> M2["Phase 8 — M2\nTASK-007..008\nWebhook诊断重试/清理日志"]
    M2 --> P9["Phase 9 QA\nL0/L3 全量实测 + 脱敏夹具"]
    P9 --> P10["Phase 10\n15 维独立代码审查"]
    P10 --> P11["Phase 11\n无损统一部署 + 发布准入"]
    P11 --> P12["Phase 12\n架构与文档漂移检查"]
    P12 --> P13["Phase 13\nv2 规划 (TASK-OPT-*)"]
```

## 关键依赖与风险控制

1. **顺序约束**：
   - `TASK-003`（`runCycle()` 单飞锁）应在 `TASK-006`（停机排空与巡检防抖去重）之前完成，便于 `shutdown` 复用统一的在途分析 Promise。
   - `TASK-005`（`api`/`web` 容器 `read_only: true` + `tmpfs`）修改后，必须在 Phase 9/11 的 L3 真实 Docker 环境中实测验证 Nginx 临时目录、Bun 临时文件与 SQLite 挂载卷均正常工作，严禁未测上线。
2. **数据零丢失红线**：
   - 全部 `M0`~`M2` 任务均**不涉及破坏性 SQLite 表结构变更**（保持现有 2 个 Drizzle 迁移兼容）。
   - 所有 L3 统一部署前必须先执行升级后的 `deploy/scripts/backup-sqlite.sh`（fail-closed `integrity_check`）。
3. **范围隔离**：
   - `TASK-OPT-001`~`003`（双 Socket 合并、高频物化表、Tauri 2 打包与 ADR-0010 多主机/IPMI）完全隔离在 v1 主线之外。

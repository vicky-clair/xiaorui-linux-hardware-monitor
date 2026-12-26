# 质量保证测试报告（EGM Mode B — Phase 9 Test Report）

> 执行日期：2026-12-26｜代码基线：`main` @ `fa575b6`｜执行环境：L0 Windows PowerShell（`CI=true pwsh -File scripts/ci.ps1`）  
> 诚实原则：严格区分 `Passed` / `Failed` / `Blocked` / `Not Run`，不编造未实测覆盖率百分比。

---

## 1. 全栈自动化测试结果总表

| 检查项 | 执行命令 | 环境 | 状态 | 实测输出摘要 |
| ------ | -------- | :--: | :--: | ------------ |
| **1. TypeScript 类型检查** | `CI=true bun --filter '*' typecheck` | L0 | **Passed** | `@lhm/protocol`、`@lhm/api`、`@lhm/web` 全部退出码 `0`（均含测试文件） |
| **2. Protocol 协议与分帧测试** | `CI=true bun --filter @lhm/protocol test` | L0 | **Passed** | **22/22 通过**（41 assertions，覆盖有效/无效黄金样例、128-bit 整数与 1 MiB 帧上限） |
| **3. Bun API 集成与安全回归** | `CI=true bun --filter @lhm/api test` | L0 | **Passed** | **14/14 通过**（6 个测试文件，含 M0 12h 窗口/单飞/熔断、M1 巡检防抖取消、M2 Webhook 2 次有界重试与诊断落库） |
| **4. React Web 单元测试** | `CI=true bun --filter @lhm/web test` | L0 | **Passed** | **8/8 通过**（97 assertions，含 UI/UX 分组导航、Hash 路由、6 主题折线色板、`connectNulls=false`） |
| **5. Web 生产构建** | `bun --filter @lhm/web build` | L0 | **Passed** | Vite 605 模块打包成功（CSS `16.96 kB` / gzip `4.32 kB`） |
| **6. Rust 格式 + Clippy + 单测** | `cargo fmt --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace` | L0 | **Passed** | **15/15 通过**（`agent-collectors` 2、`agent-core` 7、`agent-ipc` 2、`lhm-protocol` 4） |
| **7. Haskell 构建与测试** | `cabal build all && cabal test all` | L0 | **Passed** | `-Wall` 零警告；`lhm-health-engine-test`（含 H-1 黄金强一致）与 `lhm-protocol-test` 全部 `PASS` |
| **8. L3 实机 Linux UDS 与新版本统一部署验证** | `bash scripts/ci.sh` + `docker compose up -d --build` + `backup-sqlite.sh` | L3 | **Not Run（待 Phase 11 统一部署）** | 按用户指示“完成全部测试后一次性部署”，届时在 `192.168.9.165` 实机验收 |

**汇总**：L0 全量五栈 CI 合计 **61 项自动化用例套件（JS/TS 44 + Rust 15 + Haskell 2 套件）全部 `Passed`，0 Failed**；总耗时 `1m 13s`。

---

## 2. 失败根因分类统计
- **Code Defect**：0
- **Environment Issue**：0
- **Test Case Issue**：0

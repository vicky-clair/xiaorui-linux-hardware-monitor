# `core/health-engine` — Haskell 纯函数健康分析与告警引擎

> 运行时：GHC 9.10 + Cabal（`cabal.project.freeze` 锁定依赖）｜无状态内部 HTTP JSON 服务（端口 `8090`）｜遵循 [ADR-0004](../../docs/decisions/0004-bun-haskell-interface.md) 与 [ADR-0007](../../docs/decisions/0007-alert-responsibility-boundary.md)

## 职责范围
- 接收 Bun API 通过 `POST /v1/analyze` 下发的设备、传感器读数、历史样本、告警规则与上一状态，返回确定性、可解释的健康评分（0–100）、严重级别、扣分依据、趋势、MAD（中位数绝对偏差）/突变异常、跨传感器关联与告警状态机迁移。
- 所有核心分析逻辑均为**纯函数**，相同输入产生完全一致输出；状态持久化由 Bun API 负责。

## 目录结构
- `src/Health/`：10 个纯计算模块——`Engine.hs`（主编排）、`Rules.hs`、`Thresholds.hs`、`Trends.hs`、`Anomaly.hs`、`Correlation.hs`、`Scoring.hs`、`StateMachine.hs`、`Protocol.hs`、`Types.hs`。
- `app/Main.hs`：无状态 HTTP 服务（`GET /health`、`POST /v1/analyze`）。
- `test/Main.hs`：单元测试与 H-1 共享黄金样例端到端一致性断言（校验 `packages/protocol/examples/valid/analyze-request.json` → `analyze-response.json`）。
- `cabal.project` / `cabal.project.freeze`：引用 `packages/protocol/haskell` 并锁定全部依赖版本。

## 严格边界（禁止事项）
- **禁止**访问 `/sys`、`/proc`、`/dev`、执行硬件采集命令或直接读写 SQLite。
- **禁止**在分析引擎内部持有跨请求可变全局状态。

## 本地启动与验证命令
- 本地启动无状态 HTTP 服务（默认 `:8090`）：`cd core/health-engine && cabal run lhm-health-engine`
- L0（本地开发机）/ L3（Debian 13 宿主机）构建与测试：`cd core/health-engine && cabal build all && cabal test all --test-show-details=direct`

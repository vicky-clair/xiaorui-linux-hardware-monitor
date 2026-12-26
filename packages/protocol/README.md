# `packages/protocol` — 跨语言共享数据协议（单一事实来源）

> 遵循 [ADR-0005](../../docs/decisions/0005-protocol-single-source-of-truth.md)｜当前协议版本见 [CHANGELOG.md](CHANGELOG.md)（v1.0 → v1.1 → v1.2）

## 职责范围
- 以 JSON Schema（Draft 2020-12）作为全项目唯一协议事实来源，定义 Rust Agent、Bun API、Haskell Health Engine 与 React Web 之间的全部数据结构与 IPC 分帧格式。
- 严格区分四个独立状态维度：`capability_status`、`quality`、`device_status`、`severity`；超过 `2^53` 的整数统一使用十进制字符串（`UintString`）；时间统一 UTC RFC 3339。

## 目录结构
- `schemas/`：10 份 JSON Schema 定义（`common`、`host`、`device`、`sensor`、`sensor-reading`、`collector-status`、`diagnostic`、`smart-report`、`ipc-message`、`analyze`）。
- `examples/valid/` & `examples/invalid/`：三端共享黄金样例夹具（包含 `analyze-request.json` 与 `analyze-response.json`）。
- `typescript/`：`@lhm/protocol` 类型定义、Ajv Schema 校验器、IPC 帧编解码与测试。
- `rust/`：`lhm-protocol` `serde` 模型、显式校验器与 `tests/golden_fixtures.rs`。
- `haskell/`：`lhm-protocol` `aeson` 代数数据类型与 `lhm-protocol-test`。

## 严格边界（禁止事项）
- **禁止**只修改单种语言的类型定义；任何协议变更必须同步更新 Schema、TypeScript、Rust、Haskell、黄金样例、三端测试与 `CHANGELOG.md`。
- **禁止**在协议层用 `0` 表示缺失读数（缺失必须为 `value: null` + 非 `valid` 的 `quality`）。

## 验证命令
- TypeScript：`CI=true bun run test:protocol`
- Rust：`cargo test -p lhm-protocol`
- Haskell：`cd core/health-engine && cabal test lhm-protocol-test --test-show-details=direct`

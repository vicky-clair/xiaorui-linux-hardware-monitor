# `agents/linux-agent` — Rust 硬件采集 Agent

> 目标平台：Debian 13 宿主机原生运行（由 `systemd` 托管）｜Crate 划分遵循 [ADR-0008](../../docs/decisions/0008-rust-crate-layout.md)

## 职责范围
- 自动发现宿主机硬件设备、稳定设备身份（PCI 总线号 BDF / 磁盘全局标识 WWN / 序列号 / NVMe NGUID）与传感器能力。
- 调度 9 类采集器：`cpu`、`gpu`（Intel / AMD / NVIDIA 动态加载）、`hwmon`、`thermal`、`memory`、`storage`、`smart`、`nvme`、`network`。
- 数据标准化、能力（`capability_status`）/质量（`quality`）/设备状态（`device_status`）三维上报（第 4 维 `severity` 由 Haskell 健康引擎计算，见 [data-model.md](../../docs/protocol/data-model.md)）、结构化诊断、带退避的有界内存缓冲，以及经本地 Unix Domain Socket（UDS，`/run/linux-hardware-monitor/ipc.sock`）向 Bun API 上报。
- 提供零轮询控制口（`agent-ctrl.sock`），支持管理员按需触发立即全局采样（`SCAN`）。

## 目录结构
- `crates/agent-core/`：核心抽象（`collector.rs`、`command.rs` 白名单命令封装、`coverage.rs`、`host.rs`、`identity.rs`、`scheduler.rs`、`sysfs.rs`）。
- `crates/agent-collectors/`：硬件采集器实现与模拟测试（`tests/hardware_simulation.rs`）。
- `crates/agent-ipc/`：ADR-0003 4 字节大端分帧客户端、有界环形缓冲与 UDS 测试（`tests/ipc_tests.rs`）。
- `crates/agent-bin/`：`lhm-agent` 可执行入口（支持 `--interval` 12 小时超低功耗模式与控制 Socket）。

## 严格边界（禁止事项）
- **禁止**访问 SQLite、承载 Web 业务或用户管理逻辑。
- **禁止**拼接 Shell 命令或执行无超时/非白名单外部命令（强制经 `command.rs`）。
- **禁止**唤醒处于 `standby` 状态的机械硬盘；**禁止**用 `0` 代替缺失值。
- 单个采集器异常或权限不足不得导致 Agent 退出，也不得伪装为硬件故障。

## 本地运行与验证命令（环境分级见 [environment.md](../../docs/development/environment.md)）
- L0（本地开发机）/ L3（Debian 13 宿主机）校验：`cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace`
- L3 零特权本地试跑：`bash deploy/scripts/run-agent-local.sh --interval 5`
- L3 发布编译：`CARGO_BUILD_JOBS=2 cargo build --release -p lhm-agent`

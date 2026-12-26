# 技术调研与依赖许可证审计（EGM Phase 2 — Technology Research）

> 状态：Phase 2 产出（只读调研，零源码修改）｜依赖锁定基线见 [docs/architecture/versions.md](../architecture/versions.md)  
> 规则：明确区分 **已实测验证（Verified）** 与 **尚未在真实目标环境验证（Unverified）**，不凭推测补全结论。

---

## 1. 分层技术栈调研结论

### 1.1 宿主机采集层（Rust 2024 Workspace，MSRV `1.90.0`）
- **Linux 遥测接口**：
  - `/sys/class/hwmon`、`/sys/class/thermal`、`/proc/stat`、`/proc/meminfo`、`/sys/class/net`、`/sys/devices/system/cpu/cpu*/thermal_throttle`、`powercap` RAPL 均为只读内核伪文件系统，具备极低开销（L3 实测 cgroup 内存约 `1.2 MiB`）。
  - 磁盘与存储通过 `command.rs` 白名单调用 `smartctl 7.4`（`--json -n standby`）、`nvme 2.13`（JSON 输出）与 `df`，避免链接 GPL 库并确保不唤醒待机机械盘。
  - NVIDIA GPU 采用 `libloading 0.8` 运行时动态加载 `libnvidia-ml.so.1`，无驱动主机零启动失败风险。
- **验证边界**：
  - **Verified（L3 Debian 13.6）**：`hwmon`、`thermal`、`cpu`（含 RAPL 与降频）、`memory`、`storage`（含 `df` 分区容量）、SATA/USB `smart`、`network`、Intel DRM、真实 Linux Unix Domain Socket。
  - **Unverified（仅 L0/L3 模拟验证）**：真实 NVMe 硬件、NVIDIA 独显（NVML）、AMD 独显（DRM/ROCm）。

### 1.2 业务与持久化层（Bun `1.4.4` + Elysia `1.4.32` + Drizzle ORM `0.44.7` + SQLite WAL）
- **选型特性**：
  - Bun 原生内置 `bun:sqlite` 与 `Bun.password`（Argon2id），显著减少原生 C++ 插件编译风险；单进程写入 SQLite WAL 避免多写者锁争用。
  - Ajv `8.20.0` + `ajv-formats 3.0.1` 在 IPC 与 REST 边界执行 Draft 2020-12 Schema 校验。
  - `node:dns/promises` + IPv4/IPv6（含十六进制 IPv4-mapped IPv6）校验用于 Webhook SSRF 防护。
- **验证边界**：
  - **Verified（L0 + L3）**：全量 REST/WS/IPC/去重/聚合/保留/热备份与容器重建持久性。
  - **Unverified**：多主机高并发写入压测（当前单机模式无此需求，详见 `ADR-0010`）、7 天连续运行 WAL 体积与内存曲线。

### 1.3 纯函数健康分析层（Haskell GHC `9.10.3` + Cabal `3.16.1.0`）
- **选型特性**：
  - 10 模块纯计算库仅依赖 `base`、`aeson`、`bytestring`、`containers`、`text`、`time` 与 `lhm-protocol`，入口 `Main.hs` 仅增加 `network` 提供极简无状态 HTTP JSON 服务（L3 实测容器常驻内存约 `4.55 MiB`）。
  - 通过 `cabal.project.freeze` 锁定传递依赖版本，并在 Docker 多阶段构建中产出精简 `debian:bookworm-slim` 运行时镜像。
- **验证边界**：
  - **Verified（L0 + L3）**：全部纯计算单测、H-1 黄金样例端到端强一致（含 L3 实机 `POST /v1/analyze` `Bun.deepEquals === true`）。
  - **Unverified**：高并发分析请求下的 GHC RTS 并发调优（当前单主机低频调用无需高并发）。

### 1.4 展示控制台与桌面外壳（React `19.3.1` + Vite `6.4.6` + ECharts `5.6.0` + 原生 CSS）
- **选型特性**：
  - 零第三方 CSS 框架/组件库/图标库，通过 CSS Custom Properties 驱动 6 套深/浅主题、设计 Token、响应式抽屉与三语国际化，生产 CSS 仅 `4.32 kB` gzip。
  - ECharts 强制 `connectNulls: false` 保留缺失断点并接入 `ResizeObserver`。
- **验证边界**：
  - **Verified（L0）**：TypeScript 类型检查、8 套件 97 断言、Vite 生产构建。
  - **Unverified**：最新 UI/UX 升级（`b0ae51e`）尚未部署至 L3 实机浏览器巡检；`apps/desktop`（Tauri 2）未安装桌面构建工具链与打包验证（按 `OQ-001` 延后至 v2）。

---

## 2. 开源许可证合规审计

| 组件 / 关键依赖 | 许可证类型 | 使用方式 | 合规评估 |
| --------------- | ---------- | -------- | -------- |
| 本项目根工作区（`Cargo.toml` / `lhm-health-engine.cabal`） | **MIT** | 源码 | 宽松许可证 |
| Rust 核心依赖（`serde`、`tokio`、`chrono`、`uuid`、`tracing`） | **MIT / Apache-2.0** | 静态编译 | 完全兼容 MIT，无传染性 |
| Rust `libloading` | **ISC** | 静态编译 | 宽松许可证，完全兼容 |
| Bun / Elysia / Drizzle ORM / Ajv / React / Vite | **MIT** | 运行时/打包 | 完全兼容 MIT |
| Apache ECharts `5.6.0` | **Apache-2.0** | 前端打包 | 与 MIT 兼容（保留版权声明即可） |
| Haskell 依赖（`aeson`、`text`、`containers`、`bytestring`、`time`、`network`） | **BSD-3-Clause** | 静态编译 | 宽松许可证，完全兼容 |
| 宿主机外部 CLI（`smartmontools` / `nvme-cli`） | **GPL-2.0** | 独立子进程调用（`exec`） | **无静态/动态链接**，仅以标准 CLI 进程通信，不触发 GPL 传染 |
| Docker 运行时基础镜像（`oven/bun`、`debian:bookworm-slim`、`nginx-unprivileged`） | MIT / Debian DFSG / BSD-2-Clause | 容器镜像层（Digest 锁定） | 合规；严禁使用 `latest` |

> **审计结论**：全部直接依赖均为宽松开源许可证（MIT / Apache-2.0 / BSD-3-Clause / ISC），无 AGPL/GPL 代码静态链接风险。传递依赖自动化 SBOM 导出当前为 **Unverified**（可在 Phase 11 发布前按需生成）。

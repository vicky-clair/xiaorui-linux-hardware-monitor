# 功能清单与实现状态矩阵（EGM Phase 1 — Feature List）

> 对应需求基线：[requirements-analysis.md](requirements-analysis.md)｜知识地图：[../SITEMAP.md](../SITEMAP.md)  
> 状态图例：`Implemented & L3 Verified`（已实现且实机验证）、`Implemented & L0 Verified`（已实现待同步 L3）、`Implemented (Simulated Only)`（仅模拟验证）、`Scaffold Only`（仅脚手架）、`Proposed (Not Implemented)`（提议未实现）

| 功能 ID | 关联需求 | 功能模块与能力 | 归属模块 | 优先级 | 治理状态 | 实查状态 |
| ------- | -------- | -------------- | -------- | :----: | -------- | -------- |
| `FEAT-001` | `REQ-FUNC-001` | 稳定硬件身份与自动发现（PCI/WWN/Serial/NGUID） | `agents/linux-agent` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-002` | `REQ-FUNC-002` | CPU（利用率/频率/RAPL 功耗/过热降频）、内存、hwmon、thermal、物理网卡采集 | `agents/linux-agent` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-003` | `REQ-FUNC-003` | SATA/USB 机械硬盘 SMART 扩展元数据与 `standby` 不唤醒保护 | `agents/linux-agent` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-004` | `REQ-FUNC-002` | NVMe SMART 扩展指标、NVIDIA（NVML 动态加载）/ AMD DRM GPU 采集 | `agents/linux-agent` | P1 | Confirmed | Implemented (Simulated Only) |
| `FEAT-005` | `REQ-FUNC-004` | 12 小时超低功耗模式 + `agent-ctrl.sock` 按需实时全局健康检测 | `agents/linux-agent` + `apps/api` + `apps/web` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-006` | `REQ-FUNC-010` | JSON Schema v1.0–v1.2 单一事实来源与三端黄金样例校验 | `packages/protocol` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-007` | `REQ-FUNC-011` | UDS 分帧接收、幂等去重、SQLite WAL 持久存储、1m/1h 聚合与全表保留清理 | `apps/api` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-008` | `REQ-FUNC-012` | Argon2id 登录、Bootstrap 频控、RBAC、改密吊销会话、审计日志与脱敏配置 | `apps/api` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-009` | `REQ-FUNC-013` | WebSocket 实时增量推送与兼容 12h 模式的心跳超时离线检测 | `apps/api` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-010` | `REQ-FUNC-014` | 防公式注入 CSV/JSON 导出 + SSRF/DNS 防护 HMAC Webhook 告警推送 | `apps/api` + `apps/web` | P1 | Confirmed | Implemented & L3 Verified |
| `FEAT-011` | `REQ-FUNC-020` | Haskell 10 模块纯函数健康评分、阈值、趋势、MAD/突变异常与跨传感器关联 | `core/health-engine` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-012` | `REQ-FUNC-021` | Haskell 告警状态机判定 + Bun API 告警去重/确认/恢复与降级保护 | `core/health-engine` + `apps/api` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-013` | `REQ-FUNC-030` | React 19 十六视图监控控制台（四维徽章、ECharts `connectNulls=false`） | `apps/web` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-014` | `REQ-FUNC-031` | 6 主题联动 ECharts、三语国际化、分组导航、移动端抽屉、Hash 路由与无障碍升级 | `apps/web` | P1 | Confirmed | Implemented & L0 Verified（`b0ae51e` 待部署 L3） |
| `FEAT-015` | `REQ-NFR-001/002` | 非 root 三容器 Compose、systemd 最小权限单元与 SQLite 在线热备份/恢复脚本 | `deploy` | P0 | Confirmed | Implemented & L3 Verified |
| `FEAT-016` | `REQ-FUNC-032` | Tauri 2 桌面客户端打包与分发 | `apps/desktop` | P2 | Proposed | Scaffold Only |
| `FEAT-017` | `REQ-NFR-006` | 局域网 HTTPS 反向代理实机启用与证书轮换演练 | `deploy` | P2 | Proposed | Implemented (Template Only) |
| `FEAT-018` | `REQ-FUNC-006` | 多主机远程上报（HTTPS + 每主机令牌）与 IPMI / Redfish 带外硬件采集 | 跨模块（ADR-0010） | P2 | Proposed | Proposed (Not Implemented) |

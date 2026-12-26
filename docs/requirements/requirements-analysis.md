# 需求分析基线（EGM Phase 1 — Requirements Analysis）

> 状态：**Phase 1 已于 2026-12-26 经项目所有者评审确认**（全部待决问题见 [open-questions.md](open-questions.md)）｜基线提交：`main` @ `b0ae51e`  
> 环境约定：`L0` = 本地开发机，`L3` = 真实 Debian 13 宿主机（见 [../development/environment.md](../development/environment.md)）。本文件严格区分 **Confirmed** 与 **Proposed / Deferred**。

---

## 1. 产品目标与用户角色

### 1.1 产品定位
面向 Debian 13 Linux 主机的全栈硬件监控与可解释健康分析平台：在保持低功耗、最小权限与零数据伪造的前提下，提供 CPU、GPU、主板、内存、存储/SMART、NVMe、风扇/电压/功耗、物理网卡与分区容量的实时遥测、历史趋势、纯函数健康评分与告警管理。

### 1.2 目标角色
| 角色 | 权限与典型诉求 |
| ---- | -------------- |
| **管理员（`admin`）** | 初始化账户、查看全量监控与诊断、按需触发全局健康巡检、配置告警规则与确认告警、配置保留策略与 Webhook、执行生产备份与升级 |
| **只读观察者（`viewer`）** | 查看实时遥测、历史曲线、SMART 详情、覆盖率与诊断日志；禁止修改配置、规则或确认告警 |
| **宿主机运维者（Host Operator）** | 以最小非 root 权限托管 `lhm-agent.service` 与 Docker Compose 栈，保障不干扰宿主机已有业务与不唤醒休眠硬盘 |

---

## 2. 功能性需求（Functional Requirements）

### 2.1 硬件发现与采集（Rust Agent）
| ID | 需求描述 | 确认状态 | 验收要点 |
| -- | -------- | -------- | -------- |
| `REQ-FUNC-001` | 自动发现宿主机硬件设备、稳定身份（PCI BDF / WWN / 序列号 / NVMe NGUID）与传感器能力 | **Confirmed** | 禁止使用 `gpu-001` / `hwmon3` 等易变序号作为设备 ID |
| `REQ-FUNC-002` | 支持 9 类采集器（`cpu`、`gpu`、`hwmon`、`thermal`、`memory`、`storage`、`smart`、`nvme`、`network`），含分区容量与 CPU 降频计数 | **Confirmed** | 单个采集器异常不得导致 Agent 退出；缺失值上报 `null` + 非 `valid` 质量 |
| `REQ-FUNC-003` | 机械硬盘 SMART 采集必须检测电源状态，严禁唤醒 `standby` 待机硬盘 | **Confirmed** | 待机盘标记 `device_status=standby`，跳过唤醒并保留最新有效历史 |
| `REQ-FUNC-004` | 支持 12 小时超低功耗定时采集模式 + 零轮询控制口（`agent-ctrl.sock` `SCAN`）按需实时巡检 | **Confirmed** | 空闲零轮询，管理员触发后即时采集并入库 |
| `REQ-FUNC-005` | 外部命令（`smartctl` / `nvme` / `df`）强制走白名单、参数数组、超时与输出上限封装 | **Confirmed** | 禁止拼接 Shell 命令；权限不足与不支持分别如实上报诊断 |
| `REQ-FUNC-006` | 多主机远程推送传输与带外硬件（IPMI / Redfish）采集 | **Proposed** | 依赖 `ADR-0010` 批准，当前严禁提前实现 |

### 2.2 协议、持久化与业务 API（Bun API + Shared Protocol）
| ID | 需求描述 | 确认状态 | 验收要点 |
| -- | -------- | -------- | -------- |
| `REQ-FUNC-010` | JSON Schema（`packages/protocol`）作为唯一协议事实来源，强制四维正交状态与 `>2^53` 十进制字符串传输 | **Confirmed** | 三端（TS / Rust / Haskell）共享黄金样例校验全部通过 |
| `REQ-FUNC-011` | Bun API 作为唯一 SQLite 写入者，实现 UDS 分帧接收、`(agent_instance_id, sequence)` 去重、重入 1m/1h 聚合与全表保留清理 | **Confirmed** | 容器重启与重建不丢数据；变更表结构必须走 Migration |
| `REQ-FUNC-012` | 提供 Argon2id 认证、一次性 Bootstrap 初始化（带频控）、RBAC、改密/禁用吊销会话、敏感配置脱敏与审计日志 | **Confirmed** | `viewer` 无法写配置/删改规则/ack 告警；日志与响应不泄露密钥 |
| `REQ-FUNC-013` | 提供实时 WebSocket 增量推送、心跳超时离线检测（兼容 12h 低功耗模式且不误伤 `standby` 盘） | **Confirmed** | 超时阈值绑定 `stale_after_seconds`，WS 断开前端显式提示 |
| `REQ-FUNC-014` | 提供安全 CSV/JSON 历史导出（防公式注入、保留 `null` 与 `0` 区分）与带 SSRF/DNS 防护的 HMAC-SHA256 Webhook 通知 | **Confirmed** | 拦截回环/云元数据/IPv4-mapped IPv6/DNS SSRF，合法放行 RFC1918 局域网 |

### 2.3 纯函数健康分析与告警（Haskell Health Engine）
| ID | 需求描述 | 确认状态 | 验收要点 |
| -- | -------- | -------- | -------- |
| `REQ-FUNC-020` | 无状态 HTTP JSON 分析引擎，提供规则阈值评估、趋势分析、MAD/突变异常检测、跨传感器关联与可解释 0–100 评分 | **Confirmed** | 零 IO、零 SQLite；相同输入确定性输出；黄金样例端到端强一致 |
| `REQ-FUNC-021` | 告警状态机（`ok` / `pending` / `firing` / `resolved`）由 Haskell 纯计算判定，生命周期持久化与确认由 Bun API 管理 | **Confirmed** | 遵循 ADR-0007；引擎不可达时降级为 `unknown`，绝不伪造正常 |

### 2.4 Web 控制台与桌面客户端（React Web / Tauri 2）
| ID | 需求描述 | 确认状态 | 验收要点 |
| -- | -------- | -------- | -------- |
| `REQ-FUNC-030` | 提供 16 个核心监控与管理视图，展示四维正交徽章、历史断点曲线（`connectNulls=false`）与全局告警横幅 | **Confirmed** | 前端绝不推断健康状态或补零 |
| `REQ-FUNC-031` | 支持 6 套深/浅背景主题联动 ECharts、中文/English/日本語三语本地化、分组导航、移动端抽屉、URL Hash 路由与键盘无障碍 | **Confirmed** | `:focus-visible`、`prefers-reduced-motion`、对比度 ≥ 4.5:1 |
| `REQ-FUNC-032` | Tauri 2 桌面客户端复用 Web 控制台并打包为可安装桌面应用 | **Deferred (v2)** | 已按 [OQ-001](open-questions.md) 确认本期仅保留脚手架，桌面打包纳入 Phase 13 / v2 |

---

## 3. 非功能性需求（Non-Functional Requirements）

| ID | 类别 | 需求描述 | 确认状态 | 当前实测基线 |
| -- | ---- | -------- | -------- | ------------ |
| `REQ-NFR-001` | 安全性 | 零 `privileged: true`、零 host network、零 `docker.sock`、零容器访问 `/sys`/`/proc`/`/dev`、全部容器非 root 运行 | **Confirmed** | L3 已验证通过 |
| `REQ-NFR-002` | 数据完整性 | 升级与重部署前必须在线热备份 SQLite，严禁重置或清空生产用户数据与历史遥测 | **Confirmed** | L3 热备份与无损重建已演练 |
| `REQ-NFR-003` | 低资源开销 | 默认高频目标 Agent CPU < 2%、内存 < 150 MB；低功耗常驻栈保持极低内存占用 | **Confirmed** | L3 实测 Agent ~1.2 MiB，三容器合计 ~69.7 MiB |
| `REQ-NFR-004` | 长期稳定性 | 生产常驻至少 7 天连续运行无内存泄漏、无 SQLite 锁死、无异常退出 | **Confirmed** | **待验证**（需 7 天持续观测记录） |
| `REQ-NFR-005` | 可验证性 | 本地 L0 CI 与 L3 CI 一键可执行；禁止虚构硬件支持或测试结果 | **Confirmed** | L0/L3 CI 已建立；NVMe/独显仅模拟验证 |
| `REQ-NFR-006` | HTTPS 加密访问 | 支持局域网可选 HTTPS（自签或内网 CA 证书）并经端到端验证 | **Confirmed (Optional)** | 已按 [OQ-003](open-questions.md) 确认默认局域网 HTTP + 可选 HTTPS 模板（ADR-0009） |

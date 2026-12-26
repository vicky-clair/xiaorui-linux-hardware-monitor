# Linux Hardware Monitor 项目开发过程审计报告

> 审计对象：`linux-hardware-monitor` 单仓库 Monorepo（Debian 13 局域网硬件监控与健康分析平台）
> 审计方式：源码静态审计 + Git 历史与文档全量通读 + 分模块深度核查（Rust / Bun API / Haskell / React Web / Deploy / 协议）
> 审计日期：2026-11-25
> 审计基准：`AGENTS.md` v2.0.0 红线与阶段规范、`docs/decisions/`（ADR-0001~0010）、`docs/testing/testing.md`、`docs/development/environment.md`

---

## 1. 审计概述

### 1.1 审计范围与方法

| 维度 | 覆盖内容 |
| ---- | ---- |
| 开发过程 | Git 历史（31 提交）、阶段推进时序、ADR 决策流程、验收证据、提交规范、构建产物管理 |
| Rust Agent | `agents/linux-agent/` 4 crates 全部源码、测试、`Cargo.toml` |
| Bun API | `apps/api/src/**`、`apps/api/drizzle/`、`apps/api/tests/`、`packages/protocol/typescript/` |
| Haskell 引擎 | `core/health-engine/src/Health/*`、`app/Main.hs`、`test/Main.hs`、`cabal.project(.freeze)` |
| React Web | `apps/web/src/**`、`apps/web` 测试、`apps/desktop/`（Tauri 脚手架） |
| 部署 | `deploy/docker/*`、`deploy/systemd/*`、`deploy/scripts/*`、`.github/workflows/ci.yml` |
| 协议 | `packages/protocol/`（schemas / examples / 三端绑定 / CHANGELOG） |

**方法**：源码逐行静态审计（read/grep/glob）+ Git 元数据核对 + 规范逐条对照。未在 L3 实体机上执行目标代码，也未做动态漏洞探测；对「真实硬件验证」类声明仅能核对其**文档证据与诚实标注**，无法复核其真实性本身。

### 1.2 核心结论（先读这段）

该项目在**「不得虚构硬件数据 / 正确区分状态维度 / 职责边界 / 最小权限 / 无硬编码密钥」**等最高优先级红线上**合规度高、证据充分**：Rust 采集器全部读取真实 `/sys`、`/proc` 或白名单命令，未发现伪造数值；前端正确区分 null 与 0 且有回归测试锁定；Haskell 引擎纯计算零 IO/DB；Docker/systemd 逐行核查无 privileged / host network / docker.sock / root 容器 / `User=root`；无命令注入、无任意文件读写、无硬编码密钥、无未鉴权写接口。

同时存在**若干中高危工程缺陷与一处进程性风险**，需要在正式交付前处理：

1. **（高）Haskell 黄金样例与真实引擎输出不一致** —— `analyze-response.json` 的 `threshold_source`、扣分、关联、文案均与 `Health.Engine.analyze` 实际行为不符，且没有任何测试把两者挂钩，三端一致性测试通过但未真正验证引擎输出正确性。
2. **（中）IPC Unix Socket 无 Agent 身份鉴权** —— 本地任意同组进程可伪造遥测写库。
3. **（中）Webhook SSRF 防护不完整** —— 未阻断 RFC1918 私网 / 回环 / IPv6 元数据变体，且存在 DNS rebinding。
4. **（中）心跳超时（10s/30s）在 API 侧未实现** —— Agent 失联无法被检测、`device_status` 不降级为 offline。
5. **（中）多处「0 代缺失」擦边** —— NVMe 硬编码 `rotation_rate_rpm=0`、SMART raw 值解析失败兜底 `"0"`。
6. **（进程性）开发节奏极度压缩、L3 实测为自述证据** —— 核心 6 个阶段在约 6 小时内提交，所有 ADR 同日"批准"，L3 实机数据仅存在于文档文字中、仓库内无可复核的采集产物。

详细分项见 §5~§7。

---

## 2. 项目与开发过程概况

### 2.1 技术栈与目录（与 ADR-0001 一致）

| 层 | 方案 | 职责边界 |
| -- | ---- | ---- |
| 采集 Agent | Rust（systemd 原生） | 硬件发现、采集、标准化、调度、诊断、IPC 发送 |
| API | Bun + Elysia + Drizzle + SQLite | REST/WS、认证、IPC 校验、唯一 SQLite 写入者、告警生命周期、审计 |
| 健康分析 | Haskell + Cabal | 纯计算：规则/阈值/趋势/异常/评分/告警状态判定 |
| 前端 | React + TS + Vite + ECharts | 展示与交互，禁止推断健康 |
| 桌面端 | Tauri 2（阶段 6 脚手架） | 纯客户端外壳 |
| 部署 | Docker Compose + Nginx + systemd | 非 root 三容器 + 原生 Agent |

### 2.2 Git 历史

- **31 个提交**，单分支 `main`，线性，全部 Conventional Commits，工作区干净。
- **时间跨度**：2026-11-20 14:42 → 2026-11-22 18:39（约 2.5 天）。
- **阶段标签**：`v0.0.0-phase0`(5001026) → `v0.1.0-phase1`(769559d) → `v0.2.0-phase2`(17d7844) → `v0.3.0-phase3`(2f04860) → `v0.4.0-phase4`(995a17b) → `v0.5.0-phase5`(fb6ddc4)；阶段 6 无标签。
- **时序合规**：每个阶段的「docs(phaseN): mark phase N accepted and enter phase N+1」提交均先于该阶段实现提交；ADR 起草（b351815）先于任何实现。阶段 0~5 已验收、阶段 6 待验收（`docs/status.md:11-19`）。

### 2.3 构建产物与密钥管理

- `.gitignore` 覆盖 `dist-newstyle/ target/ node_modules/ *.sqlite *.key *.crt .env` 等；`git ls-files` 确认**无任何构建产物/数据库/密钥被提交**。
- 全仓 grep 未发现硬编码密钥 / `BEGIN PRIVATE KEY`。

---

## 3. 开发过程审计（流程合规性）

### 3.1 ADR 决策流程 ✅

- 共 10 份 ADR：`0001~0009` 均 `accepted`，`0010`（多主机 / IPMI / Redfish）为 `proposed` 且未提前实现依赖代码（`docs/decisions/README.md:13-24`）。
- ADR 结构规范（背景 / 可选方案 / 决定 / 影响 / 验证方式），见 `0006-agent-permission-model.md`。
- **观察（客观事实，非违规）**：全部 ADR 日期均为 `2026-11-20`，提出者为 `Antigravity`（AI 代理），批准者为「项目所有者（2026-11-20）」。批准与实现集中在同一日，项目所有者是否在每一步真正人工复核无法从仓库验证。

### 3.2 阶段验收证据的诚实标注 ✅（关键正面项）

文档对「真实 vs 模拟 vs 未验证」的标注一致且诚实：

- `docs/development/environment.md:18-22` 明确：仅 L3 真实存在硬件的测试可称「真实硬件验证」；缺失硬件（NVIDIA/AMD GPU、NVMe）只能「仅模拟验证」。
- `docs/database/schema.md:47`：阶段 2 写入基准明确标注「L0 Windows 本机模拟数据」。
- `docs/protocol/data-model.md:9`：示例「仅说明格式，不代表真实硬件数据」。
- `docs/deployment/deployment.md:109` 与 `docs/status.md:30`：7 天长期稳定性测试明确列为「尚未验证项」。
- `docs/status.md:31`：Tauri 桌面安装包构建「需在具备 WebView2/GTK 工具链的环境执行并实测」。

### 3.3 风险观察（进程性，需记录）

1. **开发节奏极度压缩**：核心阶段 0~6 的实现在 2026-11-20 14:42~20:57 约 6 小时内提交完毕（Rust 采集器 + 完整 API + React + Haskell + 部署），随后 2 天迭代。对单体 AI 代理高产生成属可解释，但对人工审计而言，**L3「实机验证」的物理可行性存疑**（例：阶段 0~5 验收全部在 11-20 当日完成，而部署实测含 SMART 双盘、RAPL、systemd、容器重建持久性等多项）。
2. **L3 实测为自述证据**：`docs/deployment/deployment.md:97-108` 给出具体数值（RSS 4.75 MiB、`systemd-analyze security 4.7 OK`、SMART 54/38°C、通电 18135/14097h、RAPL 5.09W 等），但仓库内**无可复核的采集产物 / 带时间戳日志 / 脱敏 fixture**（`tests/fixtures/` 为空，见 §6.3）。
3. **文档与实现位置漂移**：`tests/hardware-simulation/`、`tests/fixtures/`、`tests/integration/`、`tests/protocol/` 四个目录均为 `.gitkeep` 空占位，而 AGENTS.md §6、testing.md §2、ADR-0005/0008 均引用它们；实际测试代码位于各 crate 内部 `tests/` 目录。

---

## 4. 架构与红线合规审计（分模块）

### 4.1 Rust Agent（采集器 + core + IPC + bin）—— 核心红线 ✅

**真实读取，无伪造**：9 个采集器（cpu/gpu/hwmon/thermal/memory/storage/smart/nvme/network）全部读取真实路径，逐条核对：

| 采集器 | 真实路径（证据） |
| ---- | ---- |
| cpu | `/proc/stat`、`/proc/loadavg`、`/proc/cpuinfo`、RAPL `/sys/class/powercap/intel-rapl:0/energy_uj`、`cpufreq/scaling_cur_freq`、`thermal_throttle/{package,core}_throttle_count` |
| memory | `/proc/meminfo`、EDAC `/sys/devices/system/edac/mc/*/ue_count` |
| thermal | `/sys/class/thermal/thermal_zone*/{type,temp}` |
| hwmon | `/sys/class/hwmon/*/{name,device,temp/fan/in/power/curr*_input}` |
| storage | `/sys/block/*/{vendor,model,wwid,serial,rotational,size}` + `df -B1 -T -P` |
| smart | `smartctl -n standby --json=c` |
| nvme | `nvme smart-log <dev> -o json` |
| network | `/sys/class/net/*/{operstate,speed,statistics/*}`（过滤虚拟接口） |
| gpu | `/sys/class/drm/card*/device/{vendor,device}`；NVIDIA 走 NVML 动态加载 |

未发现任何硬编码的固定温度/百分比伪造值。

**状态维度正确**：RAPL `PermissionDenied→PermissionDenied`、`NotFound→Unsupported`、其他→`Unavailable`（`cpu.rs:123-145`）；smart 权限拒绝 → `SMART_PERMISSION_DENIED` + `CapabilityStatus::PermissionDenied`（`smart.rs:91-116`），绝不当作硬件故障。

**其他红线全绿**：
- panic 隔离：`tokio::spawn` + `handle.await` 捕获 panic 转 `COLLECTOR_PANIC` 诊断，测试用 `PanickingCollector` 验证（`scheduler.rs:107-147,616-636`）。
- 稳定 ID：PCI BDF / WWN / 序列号 / 拓扑，无 `hwmonN`/`gpu-001` 临时序号（`identity.rs:49-59`、`hwmon.rs:154-176`）。
- smartctl：恒带 `-n standby`；退出码位掩码（bit0/1 standby、bit2-7 有效遥测）；128-bit 用 `UintString` 字符串。
- 命令白名单：`command.rs:22-30` 绝对路径白名单 + 参数数组（无 shell）+ 超时 + 2MiB 输出上限 + `kill_on_drop`；`/bin/sh -c` 被测试断言拒绝。
- 无 SQLite：4 个 Cargo.toml 依赖无任何 SQLite 库。

### 4.2 Bun API —— 安全与职责 ✅（多数）

**合规项**：Argon2id（`memoryCost: 19456` KiB / `timeCost: 2`，OWASP 基线）+ SHA-256 会话摘要 + 登录限流（`MAX_FAILED_ATTEMPTS=5` / 15 分钟窗口，用户名+IP 双维度）；IPC 分帧（4 字节大端 + 1MiB 双向强制 + schema 校验 + 事务化去重落库）；CSV 公式注入防护（`escapeCsvCell` 中和 `= + - @ \t \r`）+ 导出硬上限 10000 行；审计日志 + 一次性 bootstrap token；聚合幂等 + 分批清理；告警降级（Haskell 不可达→`unknown`，绝不伪造 normal）；无 `Bun.spawn`/`child_process`/任意文件读写/硬编码密钥；唯一 SQLite 写入者。

### 4.3 Haskell 健康引擎 —— 职责边界 ✅

- 纯计算：库 `build-depends` 仅 `aeson/base/bytestring/containers/lhm-protocol/text/time`，无 `directory/network/sqlite/process`；`grep /sys|/proc|sqlite|System.IO|readFile` 在 `src/` 零命中；IO 全部隔离在 `app/Main.hs`。
- 滞回状态机（`Rules.hs:20-28` margin 5%，Firing→Resolved 方向）；阈值四级优先级（用户 override > 硬件 crit/max > 规则 > 不可用）；MAD 异常 + 线性趋势 + 可解释扣分（`ScoreFactorRecord`）；severity/quality 分离（stale/fault→Unknown 绝不 Normal，待机盘→Normal 不唤醒）；0 与 null 正确处理（三端测试断言）。

### 4.4 协议三端一致性 ✅（局部）

- 9 个 schema + valid/invalid 黄金样例 + TS/Rust/Haskell 三端绑定 + `CHANGELOG.md`。
- 三端黄金样例确在 CI 接线（bun `test:protocol` / `cargo test --workspace` / `cabal test all`）。
- `UintString` 大整数（2^128-1、2^53+1）三端按字符串精确往返。

### 4.5 React Web —— null/0 与不推断健康 ✅

- `format.ts:34-56` 正确区分 null/missing/sensor_fault/有效 0；`App.test.tsx:40-45` 回归断言 `formatReadingValue(null,…)==="— (无数据)"` 且 `0 RPM`/`0 Hz` 保留；`TimeSeriesChart.tsx:11,97` `null` 渲染为断点（`connectNulls:false`），绝不补零。
- severity 只来自 API `analysis` 响应过滤（`App.tsx:73-75`），无前端阈值计算；`StatusBadge.tsx` 四维正交。
- 无直连数据库/硬件（全部 `/api/v1`，WS 同源）；错误有可见反馈；WS 重连指数退避封顶 15s；i18n 三语 + 6 主题真实实现。

### 4.6 部署 —— 最小权限 ✅

- `docker-compose.yml`：三容器均 `cap_drop:[ALL]` + `no-new-privileges`；**无** privileged/host/docker.sock/宿主机根挂载；唯一挂载为 IPC **目录**；全非 root（api `1000`、web `nginx-unprivileged`、health-engine `10001`）。
- systemd `lhm-agent.service`：`User=lhm-agent`（非 root）、`NoNewPrivileges/ProtectSystem=strict/RestrictNamespaces` 等全加固、`DevicePolicy=closed`、`CapabilityBoundingSet=` 默认空（capability 仅注释方案按需开启）、`MemoryMax=150M`/`CPUQuota=15%`。
- SQLite 备份用 `VACUUM INTO` + `integrity_check` + `.sha256` + 保留策略；恢复默认拒绝覆盖；HTTPS 可选且 key `0640`。

---

## 5. 问题与风险清单（按严重度汇总）

### 🔴 High（1 项）

**H-1｜Haskell 黄金样例与真实引擎输出不一致，且无测试关联**
- `packages/protocol/examples/valid/analyze-response.json` 仅被三端做「反序列化 round-trip」校验，**没有任何测试运行 `Health.Engine.analyze` 并比对输出**。
- 针对配对的 `analyze-request.json`，真实引擎会产出：`threshold_source="hardware_limit"`（样例写 `"user_device_override"`）、规则 warning 扣分 **-20.0**（样例写 **-22.0**）、温度上升趋势触发 `SUSTAINED_THERMAL_RISE`（样例 `correlations:[]`）、文案格式不同（真实 `"threshold 80.0"` vs 样例 `"threshold >= 80.0"`）。
- **影响**：CI 全绿不代表引擎输出与下游 Bun/React 期望一致，黄金样例给出虚假信心。

### 🟠 Medium（11 项）

| 编号 | 位置 | 问题 |
| ---- | ---- | ---- |
| M-1 | `apps/api/src/ipc/unixServer.ts:39-99` | IPC Unix Socket 无 Agent 身份鉴权（仅文件权限 0660），本地同组进程可伪造遥测写库、触发告警/Webhook。ADR-0006 相关边界待落地 |
| M-2 | `apps/api/src/services/notifier.ts:30-62` | Webhook SSRF 仅字符串匹配，未阻断 RFC1918 私网 / 127.0.0.1 / localhost / ::1 / IPv6 元数据变体；发送时重新解析 DNS，存在 rebinding（测试甚至断言 `192.168.9.200` 合法） |
| M-3 | `apps/api/src/ipc/processor.ts:94-99` | 心跳 10s/30s 超时在 API 侧**完全未实现**：无失联检测、无 `device_status=offline` 标记、无 socket 空闲超时 |
| M-4 | `apps/api/src/ipc/processor.ts:95-98` | `touchHostHeartbeat` 与 `advanceCursor` 两条独立语句未包事务，极端中断下 `lastSeenAt` 与游标不一致 |
| M-5 | `agents/.../nvme.rs:184-193 vs 233-318` | NVMe 传感器 `capability_status` 采集后从不解析，永远停留在 `Unknown`，覆盖报表失真 |
| M-6 | `agents/.../nvme.rs:116,120` | `rotation_rate_rpm=Some(0)` 与 `trim_supported=Some(true)` 硬编码写死，未从设备读取（「理论假设」边界擦边） |
| M-7 | `agents/.../smart.rs:385` | SMART 属性 raw 值解析失败兜底 `UintString::from(0)` → `"0"`，违反「0 是有效值、缺失用 null」（受 UintString 非空类型限制） |
| M-8 | `core/health-engine/src/Health/Thresholds.hs:62-64` + `StateMachine.hs:76-77` | 全局规则 + 硬件限值并存时，`threshold_source` 记为 `hardware_limit` 但 `threshold` 值取规则阈值（80 vs 硬件 105），来源与值错配，误导解释 |
| M-9 | `core/health-engine/src/Health/Engine.hs:58-60` | `observed` 恒取 `maximum`，对 `OpLt/OpLte`（如 `fan_speed<500` 风扇停转）应取 `minimum`，当前会掩盖慢风扇、规则可能永不触发；测试未覆盖 OpLt |
| M-10 | `packages/protocol/`（rust/haskell） | Schema 是「唯一事实来源」，但 Rust（serde 派生）/Haskell（aeson 手写）不按 `.schema.json` 校验，仅 TS 用 Ajv；一致性仅靠黄金样例兜底 |
| M-11 | `core/health-engine/src/Health/Types.hs:24` 等 | 协议版本常量多处硬编码（TS/Rust `1.0`、analyze `1.1`、CHANGELOG 已到 `1.2`），无单一来源，存在漂移风险 |
| M-12 | `apps/web/src/lib/smartMeta.ts:90-114` | 前端 `getSmartAttrTone` 按硬编码 SMART 属性阈值自算 `critical/warning` 视觉级别，与「severity 只能来自后端」存在字面张力（注释声明仅可读性增强，整机健康仍来自后端；建议所有者确认边界或改由后端返回属性级 tone） |

### 🟡 Low（约 20 项，按模块）

**Rust**：thermal 目录读取错误统一映射 `Unsupported`（未区分权限，`thermal.rs:62-68`）；network 非 PCI 网卡 ID 仍 `stable=true`（`network.rs:100-104`）；命令输出超限后靠超时而非立即 kill（`command.rs`）；白名单未 `canonicalize` 符号链接；NVMe 被 smartctl 与 nvme-cli 重复采集。

**API**：登录 IP 维度可经 `x-forwarded-for` 伪造（用户名维度仍生效）；bootstrap token 明文打印到日志 + 无失败限流；`POST /alerts/:id/ack` 未限 admin；`PUT /config` 未传敏感键集（webhook secret 可被 `is_sensitive=0` 落库后泄露）；`onError` 回传 `error.message` 泄露内部信息 + `extensions.ts:97-99` 一处静默吞异常；`analysis_results/health_events/audit_logs` 三表无保留策略（容量失控）；改密不吊销现有 session；无 CSRF token + REST 无 Origin 校验 + cookie `Secure` 默认关闭；`isOriginAllowed` 对无 Origin 请求放行；`sequence=0` 消息不去重。

**Haskell**：`out_of_range` 被映射为 severity（quality→severity 轻微渗漏，`Engine.hs:31`）；`SeverityUnknown` 排序介于 Normal/Warning 之间；无 property test（QuickCheck/tasty 已锁但未用）；`tests/protocol/` 空占位；所有 schema `additionalProperties:true`。

**Web**：`StoragePage.tsx:53-56` 进度条 `usagePercent ?? 0`（null 视觉成 0% 绿色）；`App.tsx:153` 5 分钟全局刷新静默吞错；WS 重连无最大次数 + 畸形消息静默忽略；`App.tsx:150` 注释「每 30s」与实际 5 分钟不符。

### ℹ️ Informational（3 项）

`ipc-message.schema.json` 顶层 `additionalProperties:true` 宽松；用户枚举时序侧信道（错误文案已统一）；审计日志无查询端点（`listAuditLogs` 写了但无 REST 路由暴露）。

---

## 6. 测试与验证真实性审计

### 6.1 测试覆盖情况

| 模块 | 测试位置 | 断言质量 |
| ---- | ---- | ---- |
| Rust | `agent-collectors/tests/hardware_simulation.rs`（`MockSysFs`+`MockCommandRunner`）、`agent-ipc/tests/ipc_tests.rs`、各 `#[cfg(test)]` | **诚实**：明确标注 simulated，断言真实不变量（55.0°C 换算、0 RPM 有效、坏值→`SensorFault(null)`、热拔插→`Missing(null)`、HDD standby、128-bit NVMe、panic 隔离），无「happy-path mock 伪装成功」 |
| API | `apps/api/tests/` 6 套件 | 真实（in-memory SQLite + `Bun.serve` 实连 + 真实 WebSocket），非 mock 成功 |
| Haskell | `core/health-engine/test/Main.hs` | 手写 `assertBool`，覆盖滞回/阈值优先级/0/null/bigint，但**无引擎输出↔黄金样例比对**（对应 H-1） |
| Web | `apps/web/src/App.test.tsx` | 组件/单元级，锁定 null-vs-0、6 主题；**无 E2E/浏览器测试** |
| 协议 | 三端各自测试 | 黄金样例 round-trip + bigint 往返 |

### 6.2 「真实硬件验证」的边界

- **已如实标注**：L0 基准标「模拟数据」；NVMe/NVIDIA/AMD 缺失硬件标「仅模拟验证」；7 天稳定性标「尚未验证」。
- **不能独立复核**：L3 实机测量（SMART/RAPL/CPU thermal/systemd 分值）仅存在于 `docs/deployment/deployment.md` 文字，仓库内无采集产物、无带时间戳日志、无脱敏 fixture 可供复核。这些声明的真实性需项目所有者确认。

### 6.3 目录占位 vs 实际实现

`tests/fixtures/`、`tests/hardware-simulation/`、`tests/integration/`、`tests/protocol/` 均为 `.gitkeep` 空目录，与 testing.md §2「fixtures 放 tests/fixtures/」、AGENTS.md §6 目录地图、ADR-0005/0008 引用不符；实际 fixture 与模拟测试位于 crate 内。属文档与实现的漂移，不属红线违例。

---

## 7. 总体评估与结论

### 7.1 评级

| 维度 | 评级 | 说明 |
| ---- | ---- | ---- |
| 数据真实性（不伪造硬件/不把缺失当 0） | **优**（局部擦边） | 采集器全真实读取；但 M-6/M-7 两处「0 代缺失/硬编码」需修复 |
| 架构职责边界（Rust/Haskell 不碰 DB、API 唯一写库） | **优** | 逐依赖/逐 grep 核实无越界 |
| 安全红线（命令/文件/密钥/容器权限） | **良** | 命令白名单与容器非 root 无懈可击；但 M-1 IPC 无鉴权、M-2 SSRF 不完整、L2 bootstrap 明文日志等需补 |
| 状态模型（四维正交、null/0/severity） | **优**（局部张力） | 前端 null/0 有测试锁定；M-12 前端 SMART tone 与 H 引擎 `out_of_range→severity` 有轻微渗漏 |
| 协议三端一致性 | **中** | 样例接线但 H-1 未挂钩真实输出；M-10/M-11 非 Schema 校验、版本漂移 |
| 开发流程（ADR/提交/验收/标注） | **良** | 时序、Conventional Commits、诚实标注均合规；但节奏极压缩、L3 为自述证据、验收是否真实经所有者复核不可验证 |
| 测试真实性 | **良** | 无「模拟伪装真实」；但无 E2E、无引擎输出比对、L3 无复核产物 |

### 7.2 主要优点

1. 最高优先级红线（不虚构硬件数据、正确区分 0/null/状态维度、职责隔离、最小权限）落实到位且有测试或代码证据，非口号。
2. 文档对「真实 / 模拟 / 未验证」的诚实标注是项目可信度的基石，尤其是主动声明 7 天稳定性未验证、NVMe/NVIDIA/AMD 仅模拟。
3. `command.rs` 命令白名单 + 参数数组 + 超时 + 输出上限 + `kill_on_drop` 是教科书级的命令执行封装。
4. systemd 单元默认空 capability + `DevicePolicy=closed` 的「最小权限、按需开启」设计成熟。

### 7.3 关键风险与建议优先级

1. **修复 H-1（最高优先）**：为 `Health.Engine.analyze` 增加「引擎输出 → 黄金样例」的断言测试，并修正 `analyze-response.json` 或引擎，使三端一致性测试真正验证输出正确性。
2. **修复 M-3 心跳超时**：在 API 侧实现 Agent 失联检测与 `device_status` 降级（否则「硬件监控平台」无法感知 Agent 掉线，属可用性缺陷）。
3. **加固 M-1 / M-2**：IPC socket 收紧到 Agent 专用 UID + `0600`（随 ADR-0006 落地）；Webhook 补 DNS 解析后 IP 校验 + RFC1918/回环/组播黑名单 + 固定 IP 连接防 rebinding。
4. **修复 M-6/M-7**：消除「0 代缺失」，NVMe 硬编码字段改为 `None` 或标注待验证，SMART raw 解析失败留空 + 诊断。
5. **补齐保留策略与错误处理**（L6/L5/L7）：`analysis_results/health_events/audit_logs` 增加清理；消除静默吞异常；改密吊销 session。
6. **补强测试**：Web E2E、Haskell 属性测试（QuickCheck 已锁）、引擎输出↔样例断言。

### 7.4 结论

该项目是**一个由 AI 代理在极短时间内高强度产出的、架构设计与红线意识明显高于工程细节打磨**的软件工程成果。它在最容易翻车的「数据真实性」「职责边界」「最小权限」三大红线上交出了可信的答卷，且对「真实 vs 模拟 vs 未验证」的诚实标注值得肯定；但**尚未达到「可正式交付生产」的门槛**——存在 1 个高（黄金样例与引擎输出脱节）、11 个中（IPC 无鉴权、SSRF 不完整、心跳超时缺失、多处 0 代缺失等）级别的缺陷，以及「L3 实测证据仅自述、无法独立复核」的进程性风险。建议在补齐上述高、中优先级缺陷并取得项目所有者对 L3 实测证据的人工确认后，再进入正式交付。

---

## 附录 A：文件索引（关键证据位置）

- 命令白名单：`agents/linux-agent/crates/agent-core/src/command.rs:22-30,98-181`
- smartctl 位掩码/standby：`agents/linux-agent/crates/agent-collectors/src/smart.rs:65-121`
- 稳定 ID：`agents/linux-agent/crates/agent-core/src/identity.rs:49-87`
- 认证：`apps/api/src/auth/service.ts:28-75,153-157`
- IPC 分帧：`packages/protocol/typescript/src/framing.ts:24-86`
- SSRF：`apps/api/src/services/notifier.ts:30-62,133-138`
- 滞回：`core/health-engine/src/Health/Rules.hs:20-28`、`StateMachine.hs:113-136`
- 阈值优先级：`core/health-engine/src/Health/Thresholds.hs:40-74`
- null/0 前端：`apps/web/src/lib/format.ts:34-56`、`apps/web/src/App.test.tsx:39-45`
- systemd 加固：`deploy/systemd/lhm-agent.service:7-66`
- 容器非 root：`deploy/docker/docker-compose.yml:14-17,38-41,80-83`

（完）

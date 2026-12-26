# 独立 15 维代码质量审查报告（EGM Mode B — Phase 10）

> 审查日期：2026-12-26｜审查基线：`main` @ `fa575b6`  
> 审查方式：2 个全新上下文、严格只读独立子代理并行深审（`egm-codebase-details` + `egm-design`），**本阶段零代码修改**；所有测试覆盖条目均为逐文件实查，**零编造百分比**。

---

## 一、审查总览与发布阻断结论

| 严重级别 | 去重后数量 | 是否阻断 Phase 11 发布/部署 |
| -------- | :--------: | --------------------------- |
| **Critical** | **3** | **阻断（MUST FIX）**：含 L3 容器启动必崩溃缺陷与数据丢失/误报缺陷 |
| **High** | **8** | **强烈建议修复（重点 6 项在部署前修复）** |
| **Medium** | **11** | 建议在发布前修完高影响项，其余可排入后续迭代 |
| **Low** | **7** | 后续按需清理 |

> **关键拦截价值**：本轮 Phase 10 在触发 L3 统一部署前成功拦截了 `CQ-C-001`（`web` 容器 `read_only: true` 下 `tmpfs` 缺 `uid=101,gid=101` 导致 Nginx 启动即 `Permission denied` 崩溃循环），避免了线上故障。

---

## 二、去重分级问题清单

### Critical（3 项 — 发布阻断）

| ID | 维度 | 位置（`file:line`） | 根因与实际影响 | 修复方案 |
| -- | ---- | ------------------- | -------------- | -------- |
| `CQ-C-001` | 部署与容器运行时 | `deploy/docker/docker-compose.yml:88-93`、`Dockerfile.web:16` | `nginx-unprivileged` 以 UID `101` 运行，但 `/var/cache/nginx` 与 `/var/run` `tmpfs` 仅设 `mode=0755` 未指定 `uid/gid`（默认 `root:root`），导致 `web` 容器启动即报 `13: Permission denied` 崩溃 | 显式设置 `uid=101,gid=101,mode=0755`（或 `mode=1777`） |
| `CQ-C-002` | 数据完整性与并发 | `agents/linux-agent/crates/agent-ipc/src/client.rs:206-234`、`apps/api/src/ipc/processor.ts:79-85` | 离线淘汰后，`handshake_and_flush()` 为 `IPC_BUFFER_DROPPED` 分配比既有缓冲更大的 `sequence` 并优先发送，导致 API 将 `ipc_cursors.last_sequence` 推进越界，后续缓冲的 `inventory`/`smart_report` 全被判重静默丢弃；且收到低 ACK 时 `while peek_front()` 会死循环 | 先 flush 完缓冲队列再发 `drop_msg`（或用 `sequence = 0`）；低 ACK 返回 `UnexpectedReply` 退出循环 |
| `CQ-C-003` | 算法正确性 | `core/health-engine/src/Health/Engine.hs:40-45` | `Engine.hs` 未按 `(sensor_id, metric)` 分组计算趋势与异常，多温区设备序列交错，无温设备（内存/网卡）更会将字节数与百分比拼在同一数组传入 `computeTrend`/`detectAnomalies`，系统性误报 `SUDDEN_STEP_CHANGE`/`ROBUST_MAD_SPIKE` | 按 `(hpSensorId, hpMetric)` 分组分别计算趋势与异常后再汇总设备结果 |

---

### High（8 项）

| ID | 维度 | 位置（`file:line`） | 根因与实际影响 | 修复方案 |
| -- | ---- | ------------------- | -------------- | -------- |
| `CQ-H-001` | 认证与限流安全 | `apps/api/src/routes/{auth,telemetry,alerts,extensions}.ts`、`deploy/nginx/default.conf:41-42` | Nginx 使用 `$proxy_add_x_forwarded_for` 追加，API 取 `x-forwarded-for` 首段，攻击者伪造请求头即可绕过登录/Bootstrap IP 限流并伪造审计 IP | Nginx 改为 `$remote_addr`；API 优先取可信反代覆写的 `x-real-ip`（或 `xff` 末段） |
| `CQ-H-002` | 输入校验与可用性 | `apps/api/src/routes/alerts.ts:162-188` | `PATCH /api/v1/alert-rules/:id` 缺少 `Number.isFinite`、`duration >= 0` 与 `VALID_SEV` 白名单校验，非法 `severity` 入库后会使 Haskell `/v1/analyze` 持续 400 触发熔断导致全机降级 `unknown` | 复用与 `POST /alert-rules` 一致的严格参数校验 |
| `CQ-H-003` | 灾备与磁盘安全（双路共识） | `deploy/scripts/backup-sqlite.sh:25-45`、`deploy/docker/docker-compose.yml:40` | 容器热备 `VACUUM INTO` 写入仅 `64m` 的 `/tmp` tmpfs，库增长后必报 `SQLITE_FULL`；且缺 `trap` 清理残留与 `sqlite3` 路径转义 | 改为写入持久化卷 `/data/.backup-${TIMESTAMP}.sqlite` + `trap` 清理 + 路径安全转义 |
| `CQ-H-004` | 时序数据正确性 | `apps/api/src/index.ts:53,71-73`、`aggregationRepo.ts:36-93` | `from1m`/`from1h` 未向下对齐到整分/整点，而 `ON CONFLICT DO UPDATE` 全量覆盖桶内统计，导致边界分钟/小时桶被半截样本覆盖失真 | `from1m` 向下对齐整分、`from1h` 向下对齐整点 |
| `CQ-H-005` | 内存与性能（双路共识） | `core/health-engine/app/Main.hs:152-174`、`docker-compose.yml:19` | `readUntilHeaderEnd` 与 `readExact` 循环拼接严格 `BS.ByteString`（`acc <> chunk`），4 MiB 请求体呈 $O(N^2)$ 分配 ~512 MiB，易在 `256m` 容器触发 OOM | 改为 `[BS.ByteString]` 列表累积后单次 `BS.concat (reverse chunks)` |
| `CQ-H-006` | 错误处理与健壮性 | `apps/api/src/auth/service.ts:31-41` | `parseCookies()` 未捕获 `decodeURIComponent` 异常，畸形 `Cookie` 请求头（如 `%E0%A4%A`）直接导致所有鉴权接口 HTTP 500 | 包裹 `try/catch`，解码失败跳过该项 |
| `CQ-H-007` | 部署兼容（HTTPS） | `deploy/docker/docker-compose.https.yml:17-21`、`docker-compose.yml:79-85` | `web` 启用 `read_only: true` 后，可选 HTTPS 叠加配置的 `envsubst` 脚本无法写入 `/etc/nginx/conf.d/default.conf` | 在 `docker-compose.https.yml` 为 `web` 补充 `/etc/nginx/conf.d:size=4m,uid=101,gid=101,mode=0755` tmpfs |
| `CQ-H-008` | SSRF 边界 | `apps/api/src/services/notifier.ts:192-230` | `dns.lookup` 校验后仍将域名交给 `fetch` 二次解析（低 TTL DNS Rebinding TOCTOU，已在 `KI-004` 披露） | 保持局域网受信任 DNS 约束提示，v2 评估自定义连接器直连已校验 IP |

---

### Medium（11 项）

| ID | 位置 | 摘要与建议 |
| -- | ---- | ---------- |
| `CQ-M-001` | `apps/web/src/App.tsx:68-72,310,419` | Skip Link `#main-content` 触发 `hashchange` 强制跳回总览页；应 `preventDefault()` 聚焦 `<main tabIndex={-1}>` |
| `CQ-M-002` | `apps/web/src/styles.css:997-1010` | 移动端关闭态抽屉仅 `translateX(-100%)`，键盘 Tab 会盲穿 16 个不可见按钮；应加 `visibility: hidden` |
| `CQ-M-003` | `apps/web/src/components/TimeSeriesChart.tsx:66,113-132` | 每次更新重建 ECharts 实例且 Tooltip `seriesName` 未 HTML 转义；应拆分挂载/更新 `useEffect` 并转义 HTML |
| `CQ-M-004` | `apps/web/src/pages/TemperatureHistoryPage.tsx:71-115,244` | 异步请求缺 `cancelled` 防竞态、`<ErrorState>` 缺 `onRetry`、统计卡 `key={st.name}` 可能重复 |
| `CQ-M-005` | `apps/api/src/repositories/db.ts:34-38` | `PRAGMA auto_vacuum = INCREMENTAL` 置于 `journal_mode = WAL` 之后且对存量库需一次 `VACUUM` 生效 |
| `CQ-M-006` | `apps/api/src/repositories/aggregationRepo.ts:95-199` | `pruneExpired()` 未清理过期 `app_sessions`/`login_attempts`；超过 5m 的断连重放原始行因无 1m 桶永不清理 |
| `CQ-M-007` | `apps/api/src/services/notifier.ts:253-280` | `dispatchTransitions` 仅在 `attempt > 0` 查 `budgetMs`，多条告警首试可绕过 15s 总预算 |
| `CQ-M-008` | `apps/api/src/routes/extensions.ts:167-178`、`telemetryRepo.ts:732` | `/export/readings` 允许 10,000 行但仓储层硬截断为 2,000 行 |
| `CQ-M-009` | `agents/linux-agent/crates/agent-bin/src/main.rs:275-289` | IPC 退避时长仅打印日志未实际延迟重试；常驻循环未发 `Heartbeat` |
| `CQ-M-010` | `agents/linux-agent/crates/agent-collectors/src/{smart.rs,gpu/*}` | `smart_temp` 丢弃 `Standby` 状态报告（30m 内误判 `unknown`）；`intel.rs` 注册温度未采集、`nvidia.rs` 每 3s 重复 `dlopen`、`amd.rs` 指标名未统一 |
| `CQ-M-011` | `apps/api/src/{ipc/agentControl.ts,repositories/alertRepo.ts}`、`core/health-engine/src/Health/{Scoring,Anomaly}.hs` | `agentControl` 超时未 `socket.end()`；删规则遗留 `alert_states`；`stale_after_seconds` DB 配置未全局生效；Haskell `scoreDevice` 未特判 `DeviceOffline` |

---

### Low（7 项）

- `CQ-L-001`：`apps/api/src/index.ts:160-167` — 优雅停机未等待后台 `notifier` 在途重试排空。
- `CQ-L-002`：`apps/web/src/pages/AlertsPage.tsx:123-135,413-432` — `handleApplyPresets` 缺防双击禁用态，`handleCreate` 缺纯空格与有限数校验。
- `CQ-L-003`：`apps/web/src/pages/{StoragePage,DevicesPage}.tsx` — 详情拉取缺请求序号竞态守卫；`selfTestLastHours === 0` 被 truthy 判断省略显示。
- `CQ-L-004`：`apps/web/src/App.tsx:231-247` — 登出时全局告警轮询回调缺 `cancelled` 守卫。
- `CQ-L-005`：`deploy/scripts/{backup-sqlite,restore-sqlite}.sh` — `.sha256` 含绝对路径；`restore-sqlite.sh` 覆盖非原子（应先写临时文件再 `mv -f`）。
- `CQ-L-006`：`apps/api/src/routes/auth.ts:135-190`、`websocket/hub.ts` — 允许降级最后一名 `admin`；WS 缺连接上限与禁用用户主动踢线。
- `CQ-L-007`：`agents/linux-agent/crates/agent-core/src/command.rs:142-151` — `tokio::join!` 超 2 MiB 时未立即 `try_join!` 终止子进程；`startUnixIpcServer` 缺 Unix 自动化测试。

---

## 三、精确文件/符号测试覆盖实查表（零编造百分比）

| 模块 | 直接/间接有自动化测试的源文件 | 零自动化测试的源文件（事实清单） |
| ---- | ------------------------------ | ---------------------------------- |
| `apps/api/src/`（22 文件） | `app.ts`、`auth/service.ts`、`config/env.ts`、`ipc/processor.ts`、`ipc/unixServer.ts`（仅 `IpcStreamSession`）、`middleware/envelope.ts`、`repositories/{aggregationRepo,alertRepo,authRepo,db,schema,telemetryRepo}.ts`、`routes/{alerts,auth,extensions,health,telemetry}.ts`、`services/{healthClient,notifier}.ts`、`websocket/hub.ts` | **`src/index.ts`**、**`src/ipc/agentControl.ts`**、**`startUnixIpcServer` 符号**、`PATCH/DELETE /alert-rules/:id`、`DELETE /users/:id` |
| `core/health-engine/`（11 文件） | `src/Health/{Anomaly,Correlation,Engine,Protocol,Rules,Scoring,StateMachine,Thresholds,Trends,Types}.hs`（全部 10 模块均在 `test/Main.hs` 覆盖） | **`app/Main.hs`**（HTTP 服务、并发 `QSem`、超时） |
| `agents/linux-agent/`（23 文件） | `agent-core/src/{lib,command,identity,scheduler,sysfs,collector,coverage}.rs`、`agent-collectors/src/*`（全 9 类基于 Mock 覆盖）、`agent-ipc/src/{lib,buffer,client}.rs` | **`agent-core/src/host.rs`**、**`agent-bin/src/main.rs`**、`OsCommandRunner` 超时/截断、`LocalSysFs`、`nvidia.rs` 真机 `dlopen` |
| `apps/web/src/`（21 业务文件） | `App.tsx`（部分导出）、`components/{States,StatusBadge,TimeSeriesChart}.tsx`、`lib/{format,i18n,theme}.ts(x)`、`pages/{Alerts,Analysis,Config,Coverage,Login,Overview,Storage}Page.tsx`（视图静态渲染） | `lib/{api,ws,smartMeta}.ts`、`pages/{Devices,Diagnostics,SensorCategory,TemperatureHistory}Page.tsx`（缺交互/DOM 事件单测） |
| `packages/protocol/` | `typescript/src/*`、`rust/src/lib.rs`、`haskell/src/Lhm/Protocol.hs`（三端黄金样例全覆盖） | 无 |
| `deploy/` & `scripts/` | 无自动化测试（仅静态校验与 L3 人工实测） | 全部 Compose / Nginx / systemd / Shell 脚本 |

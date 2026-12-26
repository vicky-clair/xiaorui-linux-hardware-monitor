# 发布说明（Release Notes — `v1.0.0-rc1`）

> 发布日期：2026-12-26｜适用平台：Debian 13（x86_64）宿主机 + Docker Compose 局域网部署

---

## 本次版本核心亮点

### 1. 控制台 UI/UX 全面升级（`apps/web`）
- 完善 4/8px 设计 Token、CJK 字体回退与数值 `tabular-nums` 等宽对齐，修正 `warm` 主题强调色（`#0f766e`）消除与警告色冲突。
- 16 个视图归纳为 4 组语义导航 + 轻量内联 SVG 图标，桌面端侧栏/顶栏吸顶，移动端升级为支持 `Escape`/遮罩关闭的侧滑抽屉（关闭态 `visibility: hidden` 防键盘穿透）。
- 零依赖 URL Hash 路由（刷新不丢失页面、支持前进/后退）、Skip Link 键盘无障碍、骨架屏加载态、选中设备高亮与平滑滚动、告警规则行内二次确认删除、ECharts 实例复用与 Tooltip HTML 转义。

### 2. 可靠性与数据完整性加固（EGM `M0`–`M2` + Phase 10 热修）
- **12 小时低功耗模式分析修复**：解耦传感器最新读数与动态历史窗口，避免非 15 分钟内采样误报 `unknown`；聚合窗口向下对齐整分/整点避免半截桶覆盖。
- **并发与引擎保护**：Bun `HealthAnalysisService.runCycle()` 引入单飞互斥锁与连续 3 次失败熔断；Haskell `Main.hs` 补 `QSem(8)` 并发上限、5s 读超时、结构化错误日志与 $O(N)$ 字节拼接；`Health/Engine.hs` 按 `(sensor_id, metric)` 分组杜绝跨指标误报。
- **Rust Agent IPC 完整性**：修复离线缓冲淘汰诊断序号倒挂（改为先按序 flush 缓冲再发诊断）与低 ACK 死循环。
- **SQLite 空间回收与 fail-closed 热备**：保留清理后执行 `PRAGMA incremental_vacuum(200)` 与 `wal_checkpoint(PASSIVE)`；`backup-sqlite.sh` 在容器持久化卷内执行 `VACUUM INTO` 并强制 `PRAGMA integrity_check`（fail-closed）与 `trap` 清理。
- **安全加固**：`api` 与 `web` 容器全面启用 `read_only: true` + 精确 `uid=101` 最小 `tmpfs`；默认移除未交付的 `tauri://` Origin；Nginx 强制 `X-Forwarded-For $remote_addr` 防伪造绕过限流；`PATCH /alert-rules/:id` 严格校验参数；`parseCookies()` 防畸形 Cookie 触发 500；Webhook 支持最多 2 次有界重试与 5 分钟限频诊断落库。

---

## 已知限制与未验证项（诚实披露）
- **NVMe / NVIDIA / AMD 独显**：因 L3 测试宿主机为 Intel N5095A + SATA SSD + USB HDD，上述采集器仅经模拟测试验证，尚未在真实独显/NVMe 硬件实测。
- **7 天长期稳定性**：将在本轮统一部署至 L3 后开启连续 7 天观测。
- **v2 延后项**：Tauri 2 桌面端打包（`OQ-001`）、ADR-0010 多主机/IPMI（`OQ-002`）延后至下一版本规划。

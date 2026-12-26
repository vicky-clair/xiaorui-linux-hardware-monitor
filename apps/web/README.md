# `apps/web` — React 19 Web 监控控制台

> 技术栈：React 19 + TypeScript + Vite 6 + ECharts 5 + 原生 CSS Variables｜由非 root Nginx 容器托管静态产物

## 职责范围
- 提供 16 个监控与管理视图（总览、CPU、GPU、主板、内存、存储/SMART、NVMe、温度历史、风扇与电压、网络接口、告警中心、健康评分与分析、硬件设备、传感器覆盖率、采集器诊断、系统配置）及登录/初始化管理员流程。
- 6 套深/浅色背景主题（`slate` / `obsidian` / `forest` / `amethyst` / `snow` / `warm`）联动 ECharts 配色与 `color-scheme`。
- 中文 / English / 日本語 三语国际化（含诊断日志、Haskell 评分依据、传感器名称与 SMART 属性释义本地化）。
- 分组导航与移动端抽屉、URL Hash 路由持久化、WebSocket 实时增量刷新与统一状态反馈。

## 目录结构
- `src/App.tsx`：主框架、分组导航、移动端抽屉、Hash 路由、全局红/橙色告警横幅。
- `src/styles.css`：设计 Token（间距、圆角、阴影、动效、`:focus-visible`、`prefers-reduced-motion`）与 6 主题变量。
- `src/components/`：`States.tsx`（骨架屏/空态/错误/权限提示/WS 状态）、`StatusBadge.tsx`（四维正交徽章）、`TimeSeriesChart.tsx`（ECharts `connectNulls=false` + `ResizeObserver`）。
- `src/lib/`：`api.ts`、`ws.ts`、`format.ts`、`i18n.tsx`、`theme.tsx`、`smartMeta.ts`。
- `src/pages/`：11 个页面组件支撑 16 个视图；`src/App.test.tsx`：前端回归测试套件。

## 严格边界（禁止事项）
- **禁止**在前端推断整机健康状态、计算健康分或绕过 Bun API。
- **禁止**将缺失值（`null`）渲染为 `0` 或在折线图中连线补齐（强制 `connectNulls: false`）。
- 遵循 [docs/web/ui-spec.md](../../docs/web/ui-spec.md) 与 `AGENTS.md` UI/UX 要求。

## 本地启动与验证命令
- 本地开发启动：`bun --filter @lhm/web dev`（Vite 默认代理 `/api` 至本地 Bun API，详见 `vite.config.ts`）
- 类型检查、单测与构建（`CI=true` 确保非交互单次运行）：`CI=true bun run typecheck && CI=true bun run test:web && bun run build:web`

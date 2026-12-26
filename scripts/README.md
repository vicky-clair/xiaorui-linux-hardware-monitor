# `scripts` — 开发、本地 CI 与远程同步脚本

> 开发与验证环境约定见 [docs/development/environment.md](../docs/development/environment.md)

## 脚本清单
- `ci.ps1`：L0（Windows PowerShell）一键全量本地 CI，依次执行 TypeScript 类型检查、Bun Protocol/API/Web 测试、Web 生产构建、Rust `fmt`/`clippy`/`test` 与 Haskell `cabal build`/`test`。
- `ci.sh`：L3（Debian 13 Bash）全量本地 CI（含真实 Linux Unix Domain Socket 测试）。
- `sync-to-l3.ps1`：仅打包当前 Git `HEAD` 已跟踪源码同步至远程 Debian 13 隔离工作目录，**不覆盖**远程 `.env`、SQLite 数据卷与 `backups/` 目录。

## 使用说明
- Windows 全量校验：`pwsh -File scripts/ci.ps1`
- Debian 13 全量校验：`bash scripts/ci.sh`
- 同步至 L3：`pwsh -File scripts/sync-to-l3.ps1 -RemoteTarget <user>@<host>`

## 严格边界（禁止事项）
- 禁止在脚本中硬编码 SSH 密码、API 密钥或生产环境凭据。
- 禁止在 Windows `pwsh` 中直接执行 Linux 专属采集命令并将失败误报为硬件不支持。

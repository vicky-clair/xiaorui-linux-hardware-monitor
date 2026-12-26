# `deploy` — 生产部署、权限加固与运维脚本

> 目标平台：Debian 13｜遵循 [ADR-0006](../docs/decisions/0006-agent-permission-model.md) 与 [ADR-0009](../docs/decisions/0009-lan-deployment-and-https.md)｜详细手册见 [docs/deployment/deployment.md](../docs/deployment/deployment.md)

## 目录结构
- `docker/`：
  - `docker-compose.yml`：默认局域网非 root 三容器栈（`health-engine`、`api`、`web`），使用本地持久化卷 `lhm_sqlite_data` 与目录挂载 `/run/linux-hardware-monitor`。
  - `docker-compose.https.yml`：可选 TLS/HTTPS 叠加配置。
  - `Dockerfile.api`、`Dockerfile.health-engine`、`Dockerfile.web`：多阶段非 root 构建镜像。
  - `.env.example`：环境变量模板（真实 `.env` 已被 `.gitignore` 忽略，严禁提交）。
- `nginx/`：`default.conf`（HTTP 局域网反代与 WebSocket 转发）与 `https.conf.template`（可选 HTTPS 模板）。
- `systemd/`：`lhm-agent.service`、`lhm-tmpfiles.conf` 与 [systemd/README.md](systemd/README.md)（最小权限非 root 托管与 12 小时超低功耗模式配置）。
- `scripts/`：`backup-sqlite.sh`（在线热备份 + 完整性校验 + SHA-256）、`restore-sqlite.sh`（停服恢复演练）、`gen-self-signed-cert.sh`、`run-agent-local.sh`。

## 快速部署与无损升级顺序
1. **首次初始化宿主机**：按 [systemd/README.md](systemd/README.md) 创建 `lhm-agent` 用户与共享组、配置 `/etc/tmpfiles.d/linux-hardware-monitor.conf`（`0770`）并安装启用 `lhm-agent.service`。
2. **准备环境变量**：从 `deploy/docker/.env.example` 复制生成 `deploy/docker/.env`，填写与共享组一致的 `LHM_UID` / `LHM_GID` 与局域网 `LHM_ALLOWED_ORIGINS`。
3. **升级前强制在线热备**：`LHM_DOCKER_CONTAINER=lhm-api-1 bash deploy/scripts/backup-sqlite.sh /data/lhm.sqlite ./backups 14`。
4. **启动或无损重建容器**：`COMPOSE_PROJECT_NAME=lhm docker compose --env-file deploy/docker/.env -f deploy/docker/docker-compose.yml up -d --build health-engine api web`。
5. **验收健康状态**：确认三容器均为 `healthy`、`lhm-agent.service` 为 `active`、`GET /api/v1/health` 返回 `200`。

## 严格边界（禁止事项）
- **禁止**在 Compose 中使用 `privileged: true`、host network、挂载 Docker socket 或宿主机 `/sys`、`/proc`、`/dev`、`/`，以及使用 `latest` 镜像标签。
- **禁止**在更新部署时执行 `docker compose down -v` 删除生产 SQLite 数据卷；任何容器重建或升级前必须先执行 `backup-sqlite.sh`。
- 不得修改或干扰宿主机已有其他服务与端口。

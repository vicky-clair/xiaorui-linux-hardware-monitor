# 生产无损升级与部署操作手册（Phase 11 Deployment Guide）

> 适用目标：Debian 13 宿主机（原生 `lhm-agent.service` + 非 root Docker Compose 三容器栈）  
> **红线提醒**：严禁执行 `docker compose down -v` 或删除 `lhm_lhm_sqlite_data` 数据卷；每次升级前**必须**先执行 SQLite 在线热备份并核对 `integrity=ok`。

---

## 1. 升级前强制热备份（保护用户账号与全部历史数据）
```bash
LHM_DOCKER_CONTAINER=lhm-api-1 \
  bash ~/linux-hardware-monitor/deploy/scripts/backup-sqlite.sh \
  /data/lhm.sqlite ~/linux-hardware-monitor/backups 14
```
确认输出包含 `integrity=ok` 并生成 `.sha256` 校验文件。

## 2. 同步最新源码（不覆盖远程 `.env` 与备份目录）
在 Windows 开发机执行：
```powershell
pwsh -File scripts/sync-to-l3.ps1 -RemoteTarget <user>@<host>
```

## 3. 编译更新原生 Rust Agent 并重启 systemd 服务
在 Debian 13 宿主机执行：
```bash
cd ~/linux-hardware-monitor
CARGO_BUILD_JOBS=2 cargo clippy --workspace --all-targets -- -D warnings
CARGO_BUILD_JOBS=2 cargo test --workspace
CARGO_BUILD_JOBS=2 cargo build --release -p lhm-agent

sudo systemctl stop lhm-agent.service
sudo install -m 0755 target/release/lhm-agent /usr/local/bin/lhm-agent
sudo systemctl start lhm-agent.service
systemctl is-active lhm-agent.service
```

## 4. 无损重建三容器（`read_only: true` + 保留 SQLite 卷）
```bash
cd ~/linux-hardware-monitor
COMPOSE_PROJECT_NAME=lhm docker compose \
  --env-file deploy/docker/.env \
  -f deploy/docker/docker-compose.yml \
  up -d --build health-engine api web
```

## 5. 升级后 5 项必检清单
1. `docker compose ps`：`lhm-health-engine-1`、`lhm-api-1`、`lhm-web-1` 均为 `healthy`；
2. `systemctl is-active lhm-agent.service` 输出 `active`；
3. SQLite `PRAGMA integrity_check` 为 `ok`，且 `app_users`、`sensor_readings`、`smart_devices` 行数不少于升级前；
4. `curl -fsS http://127.0.0.1:18080/api/v1/health` 返回 `200`；
5. 再次试跑新版 `backup-sqlite.sh` 确认容器 `read_only: true` 下热备 `integrity=ok` 且无残留临时文件。

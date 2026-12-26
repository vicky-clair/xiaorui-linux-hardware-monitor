/**
 * API 侧 Unix Domain Socket IPC 监听服务端（ADR-0003：API 监听，Agent 主动连接）。
 * 使用 4 字节大端长度前缀分帧解码，经 JSON Schema 校验与去重游标处理后返回逐帧 ACK；
 * 内置并发连接上限（默认 4）、空闲连接超时回收与写背压检测。
 */
import { chmodSync, mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { encodeFrame, FrameDecoder, FrameError } from "@lhm/protocol";
import type { IpcProcessor } from "./processor.ts";

export class IpcStreamSession {
  private readonly decoder = new FrameDecoder();

  constructor(private readonly processor: IpcProcessor) {}

  /**
   * Feeds raw socket bytes, returns framed reply buffers to write back.
   * Throws FrameError on framing violations (oversized > 1 MiB, empty, invalid UTF-8).
   */
  onChunk(chunk: Uint8Array): Uint8Array[] {
    const frames = this.decoder.push(chunk);
    const replies: Uint8Array[] = [];
    for (const raw of frames) {
      const replyMsg = this.processor.processRawJson(raw);
      replies.push(encodeFrame(replyMsg));
    }
    return replies;
  }
}

export interface UnixIpcServerOptions {
  /** Socket 文件权限（默认 0660） */
  mode?: number;
  /** 最大并发连接数（默认 4，单机防护半开连接耗尽资源） */
  maxConnections?: number;
  /** 空闲连接超时回收毫秒数（默认 120000；12h 模式由入口按 staleAfterSeconds 参数化传入） */
  idleTimeoutMs?: number;
}

export interface UnixIpcServerHandle {
  socketPath: string;
  activeConnections: () => number;
  stop: () => void;
}

interface ActiveSocketEntry {
  session: IpcStreamSession;
  lastActivityMs: number;
  end: () => void;
}

/**
 * Starts the Unix Domain Socket IPC server (ADR-0003: API listens, Agent connects).
 * Only active on Unix/Linux platforms.
 */
export function startUnixIpcServer(
  socketPath: string,
  processor: IpcProcessor,
  modeOrOptions: number | UnixIpcServerOptions = 0o660,
): UnixIpcServerHandle {
  const opts: UnixIpcServerOptions =
    typeof modeOrOptions === "number" ? { mode: modeOrOptions } : modeOrOptions;
  const mode = opts.mode ?? 0o660;
  const maxConnections = Math.max(opts.maxConnections ?? 4, 1);
  const idleTimeoutMs = opts.idleTimeoutMs ?? 120_000;

  mkdirSync(dirname(socketPath), { recursive: true });
  try {
    rmSync(socketPath, { force: true });
  } catch {
    // ignore stale socket cleanup failure
  }

  const active = new Map<object, ActiveSocketEntry>();

  const listener = Bun.listen({
    unix: socketPath,
    socket: {
      open(socket) {
        if (active.size >= maxConnections) {
          console.warn(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              component: "lhm-api-ipc",
              level: "WARN",
              error_code: "IPC_MAX_CONNECTIONS_EXCEEDED",
              max_connections: maxConnections,
              message: "Rejected IPC connection because max connection cap was reached",
            }),
          );
          socket.end();
          return;
        }
        active.set(socket, {
          session: new IpcStreamSession(processor),
          lastActivityMs: Date.now(),
          end: () => socket.end(),
        });
      },
      data(socket, data) {
        const entry = active.get(socket);
        if (!entry) return;
        entry.lastActivityMs = Date.now();
        try {
          const replies = entry.session.onChunk(
            data instanceof Uint8Array ? data : new Uint8Array(data),
          );
          for (const frame of replies) {
            const written = socket.write(frame);
            if (written < frame.byteLength) {
              console.warn(
                JSON.stringify({
                  timestamp: new Date().toISOString(),
                  component: "lhm-api-ipc",
                  level: "WARN",
                  error_code: "IPC_WRITE_BACKPRESSURE",
                  written_bytes: written,
                  frame_bytes: frame.byteLength,
                  message: "Partial write detected on IPC socket; closing slow consumer",
                }),
              );
              socket.end();
              return;
            }
          }
        } catch (err) {
          if (err instanceof FrameError) {
            console.warn(
              JSON.stringify({
                timestamp: new Date().toISOString(),
                component: "lhm-api-ipc",
                level: "WARN",
                error_code: err.code,
                message: err.message,
              }),
            );
          }
          socket.end();
        }
      },
      close(socket) {
        active.delete(socket);
      },
      error(socket, err) {
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            component: "lhm-api-ipc",
            level: "ERROR",
            message: err.message,
          }),
        );
        active.delete(socket);
      },
    },
  });

  // 定期回收超过 idleTimeoutMs 无有效数据的僵死/半开连接
  const reaperIntervalMs = Math.min(Math.max(Math.floor(idleTimeoutMs / 2), 5_000), 60_000);
  const reaperTimer =
    idleTimeoutMs > 0
      ? setInterval(() => {
          const now = Date.now();
          for (const [sock, entry] of active.entries()) {
            if (now - entry.lastActivityMs > idleTimeoutMs) {
              console.warn(
                JSON.stringify({
                  timestamp: new Date().toISOString(),
                  component: "lhm-api-ipc",
                  level: "WARN",
                  error_code: "IPC_IDLE_TIMEOUT",
                  idle_timeout_ms: idleTimeoutMs,
                  message: "Closing idle IPC socket connection",
                }),
              );
              active.delete(sock);
              entry.end();
            }
          }
        }, reaperIntervalMs)
      : null;

  try {
    chmodSync(socketPath, mode);
  } catch {
    // chmod may not apply on non-POSIX filesystems
  }

  return {
    socketPath,
    activeConnections: () => active.size,
    stop: () => {
      if (reaperTimer) clearInterval(reaperTimer);
      for (const entry of active.values()) {
        try {
          entry.end();
        } catch {
          // ignore
        }
      }
      active.clear();
      listener.stop(true);
      try {
        rmSync(socketPath, { force: true });
      } catch {
        // ignore
      }
    },
  };
}

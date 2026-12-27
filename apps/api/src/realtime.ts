import type { Server, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { createClient } from 'redis';
import type { ApiEnv, AuthEnv, RealtimeEnv } from '@krikpulse/config';
import type { Logger } from '@krikpulse/logger';
import {
  REALTIME,
  wsQuerySchema,
  ballNotificationSchema,
  ballEventSchema,
  type BallEvent,
  supplementalEventSchema,
  updateNotificationSchema,
} from '@krikpulse/contracts';
import {
  type PrismaClient,
  claimPublications,
  acknowledgePublication,
  retryPublication,
} from '@krikpulse/database';

interface Fan {
  updateCursor: bigint;
  socket: WebSocket;
  cursor: number;
  replayHead: number;
  alive: boolean;
}
interface MatchHub {
  fans: Set<Fan>;
  cache: BallEvent[];
  notified: number;
}
export function retryDelay(attempt: number, config: RealtimeEnv) {
  const cap = Math.min(
    config.PUB_RETRY_MAX_MS,
    config.PUB_RETRY_BASE_MS * 2 ** Math.min(attempt, 16),
  );
  return Math.floor(cap / 2 + (Math.random() * cap) / 2);
}

export function attachRealtime(
  server: Server,
  db: PrismaClient,
  api: ApiEnv,
  auth: AuthEnv,
  config: RealtimeEnv,
  logger: Logger,
) {
  const metrics = {
    published: 0,
    notifications: 0,
    retries: 0,
    replayed: 0,
    duplicates: 0,
    repaired: 0,
    slowDisconnects: 0,
    delivered: 0,
    latencyTotalMs: 0,
    latencyMaxMs: 0,
    failures: 0,
  };
  const matches = new Map<string, MatchHub>();
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: config.WS_MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
    clientTracking: true,
  });
  let stopping = false;
  let pending = 0;
  let windowStart = Date.now();
  let upgrades = 0;
  let pumpTimer: NodeJS.Timeout | undefined;
  let pumpWork: Promise<void> | undefined;
  let publishTimer: NodeJS.Timeout | undefined;
  let publishWork: Promise<void> | undefined;
  const closeTimers = new Set<NodeJS.Timeout>();
  const upgrading = new Set<Duplex>();
  function redisClient(role: string) {
    const client = createClient({
      url: auth.REDIS_URL,
      disableOfflineQueue: true,
      commandsQueueMaxLength: config.PUB_BATCH + 2,
      pingInterval: Math.max(1, Math.floor(auth.REDIS_TIMEOUT_MS / 2)),
      socket: {
        connectTimeout: auth.REDIS_TIMEOUT_MS,
        socketTimeout: auth.REDIS_TIMEOUT_MS,
        reconnectStrategy: (attempt) => (stopping ? false : retryDelay(attempt, config)),
      },
    });
    client.on('error', () => {
      metrics.failures++;
    });
    client.on('ready', () => logger.info('realtime.redis.ready', { role }));
    client.on('reconnecting', () => logger.info('realtime.redis.reconnecting', { role }));
    return client;
  }
  const publisher = redisClient('publisher');
  const subscriber = redisClient('subscriber');
  function closeFan(socket: WebSocket, code: number, reason: string) {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.close(code, reason);
    const timer = setTimeout(() => {
      closeTimers.delete(timer);
      socket.terminate();
    }, config.WS_CLOSE_TIMEOUT_MS);
    closeTimers.add(timer);
    socket.once('close', () => {
      clearTimeout(timer);
      closeTimers.delete(timer);
    });
  }
  function send(fan: Fan, event: BallEvent) {
    if (fan.socket.readyState !== WebSocket.OPEN || event.seq <= fan.cursor) return;
    if (event.seq !== fan.cursor + 1) throw new Error('Noncontiguous persisted stream');
    const data = JSON.stringify(event);
    if (fan.socket.bufferedAmount + Buffer.byteLength(data) > config.WS_MAX_BUFFERED_BYTES) {
      metrics.slowDisconnects++;
      closeFan(fan.socket, REALTIME.close.retry, 'Slow consumer; reconnect from processed cursor');
      return;
    }
    fan.socket.send(data, (error) => {
      if (error) fan.socket.terminate();
    });
    fan.cursor = event.seq;
    metrics.delivered++;
    if (event.seq <= fan.replayHead) metrics.replayed++;
    const latency = Math.max(0, Date.now() - Date.parse(event.recordedAt));
    metrics.latencyTotalMs += latency;
    metrics.latencyMaxMs = Math.max(metrics.latencyMaxMs, latency);
  }
  // One bounded dispatcher across active matches. A round-robin fan selects each
  // page; every eligible fan shares it. Lagging replays cannot monopolize a hub.
  // Redis is only a wake-up hint; this same durable path handles replay and live.
  async function pump() {
    let more = false;
    for (const [matchId, hub] of matches) {
      if (stopping) break;
      try {
        const fan = [...hub.fans].find((entry) => entry.socket.readyState === WebSocket.OPEN);
        if (!fan) continue;
        hub.fans.delete(fan);
        hub.fans.add(fan);
        const head = await db.match.findUnique({
          where: { id: matchId },
          select: { lastSeq: true, lastUpdateSeq: true },
        });
        if (!head) {
          for (const entry of hub.fans)
            closeFan(entry.socket, REALTIME.close.retry, 'Match unavailable');
          continue;
        }
        if (stopping || !hub.fans.size) continue;
        const liveFans = [...hub.fans].filter(
          (entry) => entry.socket.readyState === WebSocket.OPEN,
        );
        const since = liveFans.reduce(
          (min, entry) => (entry.updateCursor < min ? entry.updateCursor : min),
          head.lastUpdateSeq,
        );
        if (since < head.lastUpdateSeq) {
          const updates = await db.matchUpdate.findMany({
            where: { matchId, seq: { gt: since, lte: head.lastUpdateSeq } },
            orderBy: { seq: 'asc' },
            take: config.WS_REPLAY_BATCH,
          });
          for (const row of updates) {
            const event = supplementalEventSchema.parse(row.event);
            const eventMatch =
              event.type === 'chat' ? event.message.matchId : event.commentary.matchId;
            if (eventMatch !== matchId) throw new Error('Invalid supplemental identity');
            const data = JSON.stringify(event);
            for (const entry of liveFans) {
              if (row.seq <= entry.updateCursor || entry.socket.readyState !== WebSocket.OPEN)
                continue;
              if (row.seq !== entry.updateCursor + 1n)
                throw new Error('Missing supplemental update');
              if (
                entry.socket.bufferedAmount + Buffer.byteLength(data) >
                config.WS_MAX_BUFFERED_BYTES
              ) {
                metrics.slowDisconnects++;
                closeFan(entry.socket, REALTIME.close.retry, 'Slow consumer');
                continue;
              }
              entry.socket.send(data, (error) => {
                if (error) entry.socket.terminate();
              });
              entry.updateCursor = row.seq;
            }
          }
          if (
            liveFans.some(
              (entry) =>
                entry.socket.readyState === WebSocket.OPEN &&
                entry.updateCursor < head.lastUpdateSeq,
            )
          )
            more = true;
        }
        const high = Number(head.lastSeq);
        const behind = [...hub.fans].filter(
          (entry) => entry.cursor < high && entry.socket.readyState === WebSocket.OPEN,
        );
        if (!behind.length) continue;
        const selected = fan.cursor < high ? fan : behind[0]!;
        let page = hub.cache.filter((event) => event.seq > selected.cursor);
        if (!page.length || page[0]!.seq !== selected.cursor + 1) {
          const rows = await db.ball.findMany({
            where: { matchId, seq: { gt: BigInt(selected.cursor), lte: head.lastSeq } },
            orderBy: { seq: 'asc' },
            take: config.WS_REPLAY_BATCH,
          });
          page = rows.map((row) => {
            const event = ballEventSchema.parse(row.event);
            if (event.matchId !== matchId || event.seq !== Number(row.seq))
              throw new Error('Invalid stored event identity');
            return event;
          });
          if (!page.length || page[0]!.seq !== selected.cursor + 1)
            throw new Error('Missing persisted sequence');
          hub.cache = [...hub.cache, ...page]
            .filter((event, i, all) => i === all.findIndex((other) => other.seq === event.seq))
            .sort((a, b) => a.seq - b.seq)
            .slice(-config.WS_REPLAY_BUFFER_EVENTS);
          if (high > hub.notified) metrics.repaired += page.length;
        }
        if (stopping) break;
        for (const entry of hub.fans) {
          for (const event of page) {
            if (event.seq === entry.cursor + 1) send(entry, event);
          }
          if (entry.socket.readyState === WebSocket.OPEN && entry.cursor < high) more = true;
        }
      } catch {
        // One unavailable/corrupt match must not block unrelated healthy streams.
        metrics.failures++;
      }
    }
    return more;
  }
  function wake(delay = 0) {
    if (stopping || pumpWork) return;
    if (pumpTimer) {
      if (delay !== 0) return;
      clearTimeout(pumpTimer);
    }
    pumpTimer = setTimeout(() => {
      pumpTimer = undefined;
      pumpWork = pump()
        .then((more) => {
          pumpWork = undefined;
          wake(more ? 0 : config.WS_RECONCILE_MS);
        })
        .catch(() => {
          metrics.failures++;
          pumpWork = undefined;
          wake(config.WS_RECONCILE_MS);
        });
    }, delay);
  }
  async function publish() {
    if (!publisher.isReady || stopping) return;
    const claims = await claimPublications(db, config.PUB_BATCH, config.PUB_LEASE_MS);
    await Promise.all(
      claims.map(async (claim) => {
        if (stopping) return; // Lease expiry recovers shutdown-interrupted claims.
        let timer: NodeJS.Timeout | undefined;
        try {
          const notification = ballNotificationSchema.parse({
            matchId: claim.matchId,
            seq: Number(claim.seq),
          });
          await Promise.race([
            publisher.publish(config.WS_CHANNEL, JSON.stringify(notification)),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => {
                if (publisher.isOpen) publisher.destroy();
                reject(new Error('Publish timeout'));
              }, config.PUB_COMMAND_TIMEOUT_MS);
            }),
          ]);
          await acknowledgePublication(db, claim);
          metrics.published++;
        } catch {
          metrics.retries++;
          await retryPublication(db, claim, retryDelay(claim.publishAttempts, config));
        } finally {
          clearTimeout(timer);
        }
      }),
    );
  }
  function schedulePublication() {
    if (stopping) return;
    publishTimer = setTimeout(() => {
      if (!publisher.isOpen && !stopping)
        void publisher.connect().catch(() => {
          metrics.failures++;
        });
      publishWork = publish()
        .catch(() => {
          metrics.failures++;
        })
        .finally(() => {
          publishWork = undefined;
          schedulePublication();
        });
    }, config.PUB_POLL_MS);
  }
  function reject(socket: Duplex, status: number, code: string) {
    if (socket.destroyed) return;
    const body = JSON.stringify({ error: { code } });
    socket.end(
      `HTTP/1.1 ${status} Rejected\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
    );
    // end() alone can retain a malicious half-open upgrade socket indefinitely.
    const timer = setTimeout(() => {
      closeTimers.delete(timer);
      socket.destroy();
    }, config.WS_CLOSE_TIMEOUT_MS);
    closeTimers.add(timer);
    socket.once('close', () => {
      clearTimeout(timer);
      closeTimers.delete(timer);
    });
  }
  async function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on('error', () => {});
    if (stopping) return reject(socket, 503, 'SHUTTING_DOWN');
    if (Date.now() - windowStart >= 1000) {
      windowStart = Date.now();
      upgrades = 0;
    }
    if (++upgrades > config.WS_UPGRADES_PER_SECOND) return reject(socket, 429, 'UPGRADE_LIMIT');
    if (wss.clients.size + pending >= config.WS_MAX_CONNECTIONS)
      return reject(socket, 503, 'CONNECTION_LIMIT');
    let url: URL;
    if (!/^\/ws(?:\?|$)/.test(request.url ?? '')) return reject(socket, 404, 'NOT_FOUND');
    try {
      url = new URL(request.url ?? '', 'http://localhost');
    } catch {
      return reject(socket, 400, 'INVALID_QUERY');
    }
    if (url.pathname !== REALTIME.path) return reject(socket, 404, 'NOT_FOUND');
    if (url.hash) return reject(socket, 400, 'INVALID_QUERY');
    if (request.headers.origin !== undefined && request.headers.origin !== api.WEB_ORIGIN)
      return reject(socket, 403, 'ORIGIN_FORBIDDEN');
    if (request.headers['sec-websocket-protocol'])
      return reject(socket, 400, 'UNSUPPORTED_PROTOCOL');
    const keys = [...url.searchParams.keys()];
    if (new Set(keys).size !== keys.length) return reject(socket, 400, 'INVALID_QUERY');
    const parsed = wsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return reject(socket, 400, 'INVALID_QUERY');
    pending++;
    upgrading.add(socket);
    const timer = setTimeout(
      () => reject(socket, 503, 'UPGRADE_TIMEOUT'),
      config.WS_UPGRADE_TIMEOUT_MS,
    );
    try {
      const match = await db.match.findUnique({
        where: { id: parsed.data.matchId },
        select: { lastSeq: true, lastUpdateSeq: true },
      });
      if (stopping || socket.destroyed || socket.writableEnded) return;
      if (!match) return reject(socket, 404, 'MATCH_NOT_FOUND');
      if (BigInt(parsed.data.since) > match.lastSeq) return reject(socket, 400, 'INVALID_CURSOR');
      wss.handleUpgrade(request, socket, head, (ws) => {
        const id = parsed.data.matchId;
        const hub = matches.get(id) ?? { fans: new Set<Fan>(), cache: [], notified: 0 };
        matches.set(id, hub);
        const fan: Fan = {
          updateCursor: match.lastUpdateSeq,
          socket: ws,
          cursor: parsed.data.since,
          replayHead: Number(match.lastSeq),
          alive: true,
        };
        hub.fans.add(fan);
        ws.on('pong', () => {
          fan.alive = true;
        });
        ws.on('error', () => {});
        ws.on('message', () => closeFan(ws, REALTIME.close.policy, 'Read-only stream'));
        ws.once('close', () => {
          hub.fans.delete(fan);
          if (!hub.fans.size) {
            hub.cache = [];
            matches.delete(id);
          }
        });
        wake();
      });
    } catch {
      reject(socket, 503, 'STREAM_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
      pending--;
      upgrading.delete(socket);
    }
  }
  const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    void upgrade(request, socket, head);
  };
  server.on('upgrade', onUpgrade);
  const heartbeat = setInterval(() => {
    for (const hub of matches.values())
      for (const fan of hub.fans) {
        if (!fan.alive) {
          fan.socket.terminate();
          continue;
        }
        fan.alive = false;
        if (fan.socket.readyState === WebSocket.OPEN) fan.socket.ping();
      }
  }, config.WS_HEARTBEAT_MS);
  let metricWork: Promise<void> | undefined;
  const metricTimer = setInterval(() => {
    if (metricWork) return;
    metricWork = db.ball
      .count({ where: { publishedAt: null } })
      .then((backlog) => {
        logger.info('realtime.metrics', {
          ...metrics,
          active: wss.clients.size,
          matches: matches.size,
          backlog,
          publisherReady: publisher.isReady,
          subscriberReady: subscriber.isReady,
        });
      })
      .catch(() => {
        metrics.failures++;
        logger.error('realtime.metrics.failed');
      })
      .finally(() => {
        metricWork = undefined;
      });
  }, config.WS_METRICS_MS);
  void publisher.connect().catch(() => {
    if (!stopping) logger.error('realtime.publisher.failed');
  });
  void subscriber
    .connect()
    .then(() =>
      subscriber.subscribe(config.WS_CHANNEL, (message) => {
        if (Buffer.byteLength(message) > REALTIME.notificationBytes) return;
        try {
          const value: unknown = JSON.parse(message);
          const update = updateNotificationSchema.safeParse(value);
          if (update.success) {
            if (matches.has(update.data.matchId)) wake();
            return;
          }
          const parsed = ballNotificationSchema.safeParse(value);
          if (!parsed.success) return;
          const hub = matches.get(parsed.data.matchId);
          if (!hub) return;
          metrics.notifications++;
          if (parsed.data.seq <= hub.notified) metrics.duplicates++;
          hub.notified = Math.max(hub.notified, parsed.data.seq);
          wake();
        } catch {
          metrics.failures++;
        }
      }),
    )
    .catch(() => {
      if (!stopping) logger.error('realtime.subscriber.failed');
    });
  wake();
  schedulePublication();
  return {
    async notify(matchId: string) {
      wake();
      try {
        if (!publisher.isReady) throw new Error('Redis unavailable');
        await publisher
          .withCommandOptions({ timeout: config.PUB_COMMAND_TIMEOUT_MS, rejectInFlight: true })
          .publish(
            config.WS_CHANNEL,
            JSON.stringify(updateNotificationSchema.parse({ type: 'update', matchId })),
          );
      } catch {
        metrics.failures++;
        logger.error('realtime.update.hint_failed');
      }
    },
    snapshot: () => ({
      ...metrics,
      active: wss.clients.size,
      matches: matches.size,
      publisherReady: publisher.isReady,
      subscriberReady: subscriber.isReady,
    }),
    async close() {
      stopping = true;
      server.off('upgrade', onUpgrade);
      clearInterval(heartbeat);
      clearInterval(metricTimer);
      clearTimeout(pumpTimer);
      clearTimeout(publishTimer);
      for (const socket of upgrading) socket.destroy();
      for (const socket of wss.clients)
        closeFan(socket, REALTIME.close.shutdown, 'Server shutting down');
      const closed = new Promise<void>((resolve) => wss.close(() => resolve()));
      if (publisher.isOpen) publisher.destroy();
      if (subscriber.isOpen) subscriber.destroy();
      await Promise.all([pumpWork, publishWork, metricWork, closed]);
      for (const timer of closeTimers) clearTimeout(timer);
      closeTimers.clear();
      matches.clear();
    },
  };
}

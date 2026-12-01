import { getRedisClients } from "./redis";

export interface ConnectionPresenceRecord {
  userId: string;
  socketId: string;
  name: string;
  email: string;
  color: string;
  avatarUrl: string | null;
  status: "online" | "away";
  connectedAt: string;
  expiresAt: number;
}

export interface OnlineMember {
  userId: string;
  name: string;
  email: string;
  color: string;
  avatarUrl: string | null;
  status: "online" | "away";
  connectionCount: number;
  connectedAt: string;
}

const TTL_MS = 60_000;
const TTL_SECONDS = 60;

const globalForPresence = globalThis as unknown as {
  __colabTabPresence?: Map<string, Map<string, ConnectionPresenceRecord>>;
};

const memoryConnections =
  globalForPresence.__colabTabPresence ??
  new Map<string, Map<string, ConnectionPresenceRecord>>();
globalForPresence.__colabTabPresence = memoryConnections;

function aggregateMembers(records: ConnectionPresenceRecord[]): OnlineMember[] {
  const byUser = new Map<string, OnlineMember>();
  const now = Date.now();

  for (const rec of records) {
    if (rec.expiresAt <= now) continue;
    const existing = byUser.get(rec.userId);
    if (existing) {
      existing.connectionCount += 1;
      if (rec.status === "online") existing.status = "online";
    } else {
      byUser.set(rec.userId, {
        userId: rec.userId,
        name: rec.name,
        email: rec.email,
        color: rec.color,
        avatarUrl: rec.avatarUrl,
        status: rec.status,
        connectionCount: 1,
        connectedAt: rec.connectedAt,
      });
    }
  }

  return Array.from(byUser.values());
}

export async function heartbeatPresence(
  workspaceId: string,
  record: Omit<ConnectionPresenceRecord, "expiresAt">
): Promise<OnlineMember[]> {
  const fullRecord: ConnectionPresenceRecord = {
    ...record,
    expiresAt: Date.now() + TTL_MS,
  };
  const field = `${record.userId}:${record.socketId}`;
  const redis = getRedisClients();

  if (redis) {
    try {
      const key = `presence:ws:${workspaceId}:conns`;
      await redis.pub.hset(key, field, JSON.stringify(fullRecord));
      await redis.pub.expire(key, TTL_SECONDS * 2);
      // Also store individual connection TTL key as specified in distributed presence pattern
      await redis.pub.set(
        `presence:${workspaceId}:${record.userId}:${record.socketId}`,
        "1",
        "EX",
        TTL_SECONDS
      );
      return getWorkspacePresence(workspaceId);
    } catch {
      // Fallback to in-memory map
    }
  }

  let wsMap = memoryConnections.get(workspaceId);
  if (!wsMap) {
    wsMap = new Map();
    memoryConnections.set(workspaceId, wsMap);
  }
  wsMap.set(field, fullRecord);
  return getWorkspacePresence(workspaceId);
}

export async function removeSocketPresence(
  workspaceId: string,
  userId: string,
  socketId: string
): Promise<OnlineMember[]> {
  const field = `${userId}:${socketId}`;
  const redis = getRedisClients();

  if (redis) {
    try {
      await redis.pub.hdel(`presence:ws:${workspaceId}:conns`, field);
      await redis.pub.del(`presence:${workspaceId}:${userId}:${socketId}`);
      return getWorkspacePresence(workspaceId);
    } catch {
      // Fallback
    }
  }

  const wsMap = memoryConnections.get(workspaceId);
  wsMap?.delete(field);
  return getWorkspacePresence(workspaceId);
}

export async function getWorkspacePresence(
  workspaceId: string
): Promise<OnlineMember[]> {
  const redis = getRedisClients();

  if (redis) {
    try {
      const raw = await redis.pub.hgetall(`presence:ws:${workspaceId}:conns`);
      const now = Date.now();
      const valid: ConnectionPresenceRecord[] = [];
      const expiredFields: string[] = [];

      for (const [field, json] of Object.entries(raw)) {
        const rec = JSON.parse(json) as ConnectionPresenceRecord;
        if (rec.expiresAt > now) {
          valid.push(rec);
        } else {
          expiredFields.push(field);
        }
      }

      if (expiredFields.length > 0) {
        await redis.pub.hdel(
          `presence:ws:${workspaceId}:conns`,
          ...expiredFields
        );
      }
      return aggregateMembers(valid);
    } catch {
      // Fallback
    }
  }

  const wsMap = memoryConnections.get(workspaceId);
  if (!wsMap) return [];
  const now = Date.now();
  for (const [k, rec] of wsMap.entries()) {
    if (rec.expiresAt <= now) wsMap.delete(k);
  }
  return aggregateMembers(Array.from(wsMap.values()));
}

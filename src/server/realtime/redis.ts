import Redis from "ioredis";

let pubClient: Redis | null = null;
let subClient: Redis | null = null;

export function isRedisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL);
}

export function getRedisClients(): { pub: Redis; sub: Redis } | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  if (!pubClient) {
    pubClient = new Redis(url, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
    pubClient.on("error", (err) => {
      console.error("[Redis Pub Error]", err.message);
    });
  }

  if (!subClient) {
    subClient = pubClient.duplicate();
    subClient.on("error", (err) => {
      console.error("[Redis Sub Error]", err.message);
    });
  }

  return { pub: pubClient, sub: subClient };
}

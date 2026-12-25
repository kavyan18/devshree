/**
 * DEVSHREE — SERVER-SIDE CACHE-ASIDE MODULE (Redis via Upstash REST + Memory Fallback)
 *
 * Why Upstash Redis REST instead of a persistent TCP Redis server?
 * - Compatible with Vercel Serverless Functions (stateless HTTP, zero connection-pool exhaustion).
 * - Zero extra npm dependencies (uses native Node 18+ / 24+ fetch).
 * - Free tier (500K commands/mo) is more than enough for 100-500 daily shoppers & 7,000+ products.
 * - Gracefully falls back to a bounded in-memory TTL cache when UPSTASH_REDIS_REST_URL
 *   and UPSTASH_REDIS_REST_TOKEN are not configured or temporarily unavailable.
 *
 * SECURITY:
 * - Only cache PUBLIC non-sensitive data (product catalog, categories, brands, public counts).
 * - NEVER cache auth tokens, sessions, passwords, customer profiles, or private order details.
 * - Credentials stay strictly server-side in environment variables.
 */

const MAX_MEMORY_ENTRIES = 250;
const memoryStore = new Map(); // key -> { value, expiresAt, createdAt }
const stats = { hits: 0, misses: 0, sets: 0, invalidations: 0, redisErrors: 0 };

function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (url && token && url.startsWith('https://')) {
    return { url, token };
  }
  return null;
}

export function getCacheBackendName() {
  return getRedisConfig() ? 'upstash-redis' : 'memory';
}

export function getCacheStats() {
  const total = stats.hits + stats.misses;
  return {
    ...stats,
    backend: getCacheBackendName(),
    memoryEntries: memoryStore.size,
    hitRate: total > 0 ? Number(((stats.hits / total) * 100).toFixed(1)) : 0
  };
}

function pruneMemoryIfNeeded() {
  const now = Date.now();
  for (const [k, entry] of memoryStore.entries()) {
    if (entry.expiresAt <= now) {
      memoryStore.delete(k);
    }
  }
  while (memoryStore.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey === undefined) break;
    memoryStore.delete(oldestKey);
  }
}

async function redisCommand(commandArgs) {
  const cfg = getRedisConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(commandArgs),
      signal: controller.signal
    });
    if (!res.ok) {
      stats.redisErrors++;
      return null;
    }
    const json = await res.json();
    return json ? json.result : null;
  } catch (_) {
    stats.redisErrors++;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function cacheGet(key) {
  // 1. Try Upstash Redis when configured
  const cfg = getRedisConfig();
  if (cfg) {
    const raw = await redisCommand(['GET', key]);
    if (typeof raw === 'string' && raw.length > 0) {
      try {
        stats.hits++;
        return { value: JSON.parse(raw), backend: 'upstash-redis' };
      } catch (_) {
        // Corrupt entry; fall through as miss
      }
    }
  }

  // 2. Fallback / local warm memory cache
  const entry = memoryStore.get(key);
  if (entry && entry.expiresAt > Date.now()) {
    // Refresh insertion order for lightweight LRU behavior
    memoryStore.delete(key);
    memoryStore.set(key, entry);
    stats.hits++;
    return { value: entry.value, backend: 'memory' };
  }
  if (entry) {
    memoryStore.delete(key);
  }

  stats.misses++;
  return null;
}

export async function cacheSet(key, value, ttlSeconds = 120) {
  const safeTtl = Math.max(5, Math.min(3600, Math.floor(Number(ttlSeconds) || 120)));
  stats.sets++;

  // Always warm bounded memory store
  pruneMemoryIfNeeded();
  memoryStore.set(key, {
    value,
    expiresAt: Date.now() + safeTtl * 1000,
    createdAt: Date.now()
  });

  // Mirror to Upstash Redis when configured
  if (getRedisConfig()) {
    try {
      await redisCommand(['SET', key, JSON.stringify(value), 'EX', String(safeTtl)]);
    } catch (_) {
      // Graceful degradation; memory cache already populated
    }
  }
}

/**
 * Invalidate cache entries matching a prefix (e.g. "products:" or "categories:").
 * Uses Redis SCAN+DEL when Redis is active (never blocks with KEYS).
 */
export async function invalidateCachePrefix(prefix) {
  const cleanPrefix = String(prefix || '').trim();
  if (!cleanPrefix) return { cleared: 0 };

  let cleared = 0;
  for (const key of Array.from(memoryStore.keys())) {
    if (key.startsWith(cleanPrefix)) {
      memoryStore.delete(key);
      cleared++;
    }
  }

  if (getRedisConfig()) {
    let cursor = '0';
    let guard = 0;
    do {
      const scanRes = await redisCommand(['SCAN', cursor, 'MATCH', `${cleanPrefix}*`, 'COUNT', '100']);
      if (!Array.isArray(scanRes) || scanRes.length < 2) break;
      cursor = String(scanRes[0]);
      const keys = Array.isArray(scanRes[1]) ? scanRes[1] : [];
      if (keys.length > 0) {
        await redisCommand(['DEL', ...keys]);
        cleared += keys.length;
      }
      guard++;
    } while (cursor !== '0' && guard < 10);
  }

  stats.invalidations += cleared;
  return { cleared, backend: getCacheBackendName() };
}

/**
 * Cache-aside helper: returns cached value on hit, or executes loaderFn on miss.
 */
export async function getOrSetCache(key, ttlSeconds, loaderFn) {
  const cached = await cacheGet(key);
  if (cached !== null) {
    return { value: cached.value, hit: true, backend: cached.backend };
  }
  const fresh = await loaderFn();
  if (fresh !== null && fresh !== undefined) {
    await cacheSet(key, fresh, ttlSeconds);
  }
  return { value: fresh, hit: false, backend: getCacheBackendName() };
}

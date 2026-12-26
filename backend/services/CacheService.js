const net = require('net');
const { URL } = require('url');

const MAX_MEMORY_ENTRIES = 500;
const DEFAULT_TTL_SECONDS = 120;

const memoryStore = new Map();
const stats = {
    hits: 0,
    misses: 0,
    sets: 0,
    invalidations: 0,
    redisEnabled: Boolean(process.env.REDIS_URL),
    redisConnected: false,
    lastInvalidatedAt: null
};

// Lightweight zero-dependency RESP2 command helper over TCP for optional Redis server
function sendRedisCommand(args = []) {
    return new Promise((resolve, reject) => {
        if (!process.env.REDIS_URL) {
            return reject(new Error('REDIS_URL not configured'));
        }
        let parsed;
        try {
            parsed = new URL(process.env.REDIS_URL);
        } catch (err) {
            return reject(err);
        }
        const host = parsed.hostname || '127.0.0.1';
        const port = Number(parsed.port) || 6379;
        const password = parsed.password ? decodeURIComponent(parsed.password) : null;

        const encodeCmd = (parts) => {
            let out = `*${parts.length}\r\n`;
            for (const part of parts) {
                const str = String(part);
                out += `$${Buffer.byteLength(str)}\r\n${str}\r\n`;
            }
            return out;
        };

        const socket = net.createConnection({ host, port });
        socket.setTimeout(350);
        let chunks = '';
        let authed = !password;

        socket.on('connect', () => {
            stats.redisConnected = true;
            if (password) {
                socket.write(encodeCmd(['AUTH', password]));
            } else {
                socket.write(encodeCmd(args));
            }
        });

        socket.on('data', (data) => {
            chunks += data.toString('utf8');
            if (!authed && chunks.includes('+OK\r\n')) {
                authed = true;
                chunks = chunks.slice(chunks.indexOf('+OK\r\n') + 5);
                socket.write(encodeCmd(args));
                if (!chunks) return;
            }
            if (!chunks.includes('\r\n')) return;
            if (chunks.startsWith('$-1\r\n')) {
                socket.destroy();
                return resolve(null);
            }
            if (chunks.startsWith('$')) {
                const firstCrLf = chunks.indexOf('\r\n');
                const byteLen = Number(chunks.slice(1, firstCrLf));
                const body = chunks.slice(firstCrLf + 2);
                if (Buffer.byteLength(body, 'utf8') >= byteLen + 2) {
                    socket.destroy();
                    return resolve(body.slice(0, byteLen));
                }
                return;
            }
            if (chunks.startsWith('+') || chunks.startsWith(':')) {
                socket.destroy();
                return resolve(chunks.trim());
            }
            if (chunks.startsWith('-')) {
                socket.destroy();
                return reject(new Error(chunks.trim()));
            }
        });

        socket.on('timeout', () => {
            socket.destroy();
            reject(new Error('Redis TCP timeout'));
        });

        socket.on('error', (err) => {
            stats.redisConnected = false;
            socket.destroy();
            reject(err);
        });
    });
}

function purgeExpiredFromMemory() {
    const now = Date.now();
    for (const [key, entry] of memoryStore.entries()) {
        if (entry.expiresAt <= now) {
            memoryStore.delete(key);
        }
    }
}

async function get(key) {
    purgeExpiredFromMemory();

    // 1. Hot in-memory L1 hit
    const localEntry = memoryStore.get(key);
    if (localEntry && localEntry.expiresAt > Date.now()) {
        stats.hits += 1;
        return localEntry.value;
    }

    // 2. Optional Redis L2 lookup when REDIS_URL is active
    if (process.env.REDIS_URL) {
        try {
            const raw = await sendRedisCommand(['GET', key]);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                memoryStore.set(key, {
                    value: parsed,
                    expiresAt: Date.now() + DEFAULT_TTL_SECONDS * 1000
                });
                stats.hits += 1;
                return parsed;
            }
        } catch {
            // Fall through cleanly to cache miss without blocking request
        }
    }

    stats.misses += 1;
    return null;
}

async function set(key, value, ttlSeconds = DEFAULT_TTL_SECONDS) {
    purgeExpiredFromMemory();
    if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
        const oldestKey = memoryStore.keys().next().value;
        if (oldestKey) memoryStore.delete(oldestKey);
    }

    memoryStore.set(key, {
        value,
        expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000
    });
    stats.sets += 1;

    if (process.env.REDIS_URL) {
        try {
            await sendRedisCommand(['SETEX', key, String(Math.max(1, ttlSeconds)), JSON.stringify(value)]);
        } catch {
            // Ignore transient Redis write failures; L1 memory cache remains active
        }
    }
}

async function del(key) {
    memoryStore.delete(key);
    stats.invalidations += 1;
    stats.lastInvalidatedAt = new Date().toISOString();

    if (process.env.REDIS_URL) {
        try {
            await sendRedisCommand(['DEL', key]);
        } catch {
            // ignore
        }
    }
}

async function delByPrefix(prefix) {
    let removed = 0;
    for (const key of Array.from(memoryStore.keys())) {
        if (key.startsWith(prefix)) {
            memoryStore.delete(key);
            removed += 1;
        }
    }
    if (removed > 0 || prefix) {
        stats.invalidations += 1;
        stats.lastInvalidatedAt = new Date().toISOString();
    }
    return removed;
}

async function invalidateCourseCatalogCache(slug = null) {
    await delByPrefix('courses:catalog:');
    await delByPrefix('courses:suggestions:');
    if (slug) {
        await del(`courses:slug:${String(slug).toLowerCase()}`);
    } else {
        await delByPrefix('courses:slug:');
    }
}

function clear() {
    memoryStore.clear();
    stats.hits = 0;
    stats.misses = 0;
    stats.sets = 0;
    stats.invalidations = 0;
    stats.lastInvalidatedAt = null;
}

function getStats() {
    purgeExpiredFromMemory();
    const totalLookups = stats.hits + stats.misses;
    return {
        backend: process.env.REDIS_URL && stats.redisConnected ? 'redis+memory' : 'in-memory',
        redisConfigured: Boolean(process.env.REDIS_URL),
        redisConnected: stats.redisConnected,
        entries: memoryStore.size,
        hits: stats.hits,
        misses: stats.misses,
        hitRatePercentage: totalLookups > 0 ? Math.round((stats.hits / totalLookups) * 100) : 0,
        sets: stats.sets,
        invalidations: stats.invalidations,
        lastInvalidatedAt: stats.lastInvalidatedAt
    };
}

module.exports = {
    get,
    set,
    del,
    delByPrefix,
    invalidateCourseCatalogCache,
    clear,
    getStats
};

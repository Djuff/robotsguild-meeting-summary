import { createHmac } from "node:crypto";
import { isIP } from "node:net";

const IP_LIMIT = 10;
const IP_WINDOW_SECONDS = 600;
const GLOBAL_LIMIT = 100;
const GLOBAL_WINDOW_SECONDS = 86_400;
const REDIS_TIMEOUT_MS = 2_000;

const redisScript = `
local function read_window(key)
  local raw = redis.call('GET', key)
  if not raw then return 0, -1 end
  local count = tonumber(raw)
  local ttl = redis.call('PTTL', key)
  if not count or count < 0 or count % 1 ~= 0 or ttl <= 0 then
    return nil, nil
  end
  return count, ttl
end

local ip_count, ip_ttl = read_window(KEYS[1])
local global_count, global_ttl = read_window(KEYS[2])
if not ip_count or not global_count then return {-1, 0} end

local retry_ms = 0
if ip_count >= tonumber(ARGV[1]) then retry_ms = math.max(retry_ms, ip_ttl) end
if global_count >= tonumber(ARGV[3]) then retry_ms = math.max(retry_ms, global_ttl) end
if retry_ms > 0 then return {0, math.ceil(retry_ms / 1000)} end

local next_ip = redis.call('INCR', KEYS[1])
if next_ip == 1 then redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]) * 1000) end
local next_global = redis.call('INCR', KEYS[2])
if next_global == 1 then redis.call('PEXPIRE', KEYS[2], tonumber(ARGV[4]) * 1000) end
return {1, 0}
`;

type Window = { count: number; resetsAt: number };
type LocalBuckets = { ip: Window; global: Window };
export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export class RateLimitUnavailableError extends Error {
  constructor() {
    super("Rate limit storage is unavailable");
    this.name = "RateLimitUnavailableError";
  }
}

const localBuckets: LocalBuckets = {
  ip: { count: 0, resetsAt: 0 },
  global: { count: 0, resetsAt: 0 },
};

function consumeLocalWindow(
  bucket: Window,
  limit: number,
  windowSeconds: number,
  now: number,
): RateLimitDecision {
  if (bucket.resetsAt <= now) {
    bucket.count = 0;
    bucket.resetsAt = now + windowSeconds * 1_000;
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetsAt - now) / 1_000)),
    };
  }

  bucket.count += 1;
  return { allowed: true };
}

function checkLocalQuota(): RateLimitDecision {
  const now = Date.now();
  const windows = [
    {
      bucket: localBuckets.ip,
      limit: IP_LIMIT,
      seconds: IP_WINDOW_SECONDS,
    },
    {
      bucket: localBuckets.global,
      limit: GLOBAL_LIMIT,
      seconds: GLOBAL_WINDOW_SECONDS,
    },
  ];

  windows.forEach(({ bucket, seconds }) => {
    if (bucket.resetsAt <= now) {
      bucket.count = 0;
      bucket.resetsAt = now + seconds * 1_000;
    }
  });
  const blocked = windows.filter(
    ({ bucket, limit }) => bucket.count >= limit,
  );
  if (blocked.length > 0) {
    const retryAt = Math.max(
      ...blocked.map(({ bucket }) => bucket.resetsAt),
    );
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((retryAt - now) / 1_000)),
    };
  }

  windows.forEach(({ bucket }) => {
    bucket.count += 1;
  });
  return { allowed: true };
}

function getNamespace(): string {
  const raw = process.env.VERCEL_ENV ?? "local";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getVercelClientKey(request: Request): string {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new RateLimitUnavailableError();
  }

  let identity = "local";
  if (process.env.VERCEL === "1") {
    const forwardedIp = request.headers
      .get("x-vercel-forwarded-for")
      ?.trim();
    if (!forwardedIp || isIP(forwardedIp) === 0) {
      throw new RateLimitUnavailableError();
    }
    identity = forwardedIp;
  }

  return createHmac("sha256", secret).update(identity).digest("hex");
}

function parseRedisDecision(value: unknown): RateLimitDecision {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !Number.isInteger(value[0]) ||
    !Number.isInteger(value[1])
  ) {
    throw new RateLimitUnavailableError();
  }

  if (value[0] === 1 && value[1] === 0) return { allowed: true };
  if (value[0] === 0 && value[1] >= 1) {
    return { allowed: false, retryAfterSeconds: value[1] };
  }
  throw new RateLimitUnavailableError();
}

async function checkRedisQuota(request: Request): Promise<RateLimitDecision> {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new RateLimitUnavailableError();

  let ipDigest: string;
  try {
    ipDigest = getVercelClientKey(request);
  } catch {
    throw new RateLimitUnavailableError();
  }

  const namespace = getNamespace();
  const prefix = `meeting-summary:${namespace}`;
  const keys = [
    `${prefix}:ip:${ipDigest}`,
    `${prefix}:global`,
  ];
  const body = [
    "EVAL",
    redisScript,
    String(keys.length),
    ...keys,
    String(IP_LIMIT),
    String(IP_WINDOW_SECONDS),
    String(GLOBAL_LIMIT),
    String(GLOBAL_WINDOW_SECONDS),
  ];

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    });
    if (!response.ok) throw new RateLimitUnavailableError();

    const payload: unknown = await response.json();
    if (
      !payload ||
      typeof payload !== "object" ||
      !("result" in payload)
    ) {
      throw new RateLimitUnavailableError();
    }

    return parseRedisDecision(payload.result);
  } catch {
    throw new RateLimitUnavailableError();
  }
}

export async function checkRateLimit(
  request: Request,
): Promise<RateLimitDecision> {
  if (process.env.NODE_ENV !== "production") return checkLocalQuota();
  return checkRedisQuota(request);
}

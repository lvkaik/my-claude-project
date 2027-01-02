/**
 * 进程内限流器（登录失败限流 / 导出频率限制）。
 * 与 003 后端保持同一实现思路：Map 计数，重启即清空，多实例不共享。
 */
export function createFailureLimiter({ windowMs, maxFailures }) {
  const buckets = new Map();

  function prune(now) {
    for (const [key, bucket] of buckets) {
      if (now - bucket.firstAt > windowMs) buckets.delete(key);
    }
  }

  return {
    fail(key) {
      const now = Date.now();
      prune(now);
      const bucket = buckets.get(key);
      if (!bucket || now - bucket.firstAt > windowMs) {
        buckets.set(key, { count: 1, firstAt: now });
      } else {
        bucket.count += 1;
      }
    },

    reset(key) {
      buckets.delete(key);
    },

    isBlocked(key) {
      const bucket = buckets.get(key);
      if (!bucket) return false;
      if (Date.now() - bucket.firstAt > windowMs) {
        buckets.delete(key);
        return false;
      }
      return bucket.count >= maxFailures;
    },

    remaining(key) {
      const bucket = buckets.get(key);
      if (!bucket) return maxFailures;
      if (Date.now() - bucket.firstAt > windowMs) return maxFailures;
      return Math.max(0, maxFailures - bucket.count);
    },
  };
}

/** 简单滑动窗口速率限制：返回 true 表示允许执行 */
export function createRateLimiter({ windowMs, max }) {
  const hits = new Map();

  return function allow(key) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return false;
    }
    list.push(now);
    hits.set(key, list);
    return true;
  };
}

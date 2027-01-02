/**
 * 登录失败限流（进程内）。
 *
 * 用 Map 按「用户名 + IP」计数，窗口内失败超过阈值就拒绝。
 *
 * ⚠ 这是**进程内**限流：重启即清空，多实例部署时每个实例各算各的。
 * 生产环境要跨实例生效，得换成 Redis 之类的共享存储。
 * 这里先保证单进程本地开发够用，README 的「与 PRD 的差距」里记着这一条。
 */
export function createFailureLimiter({ windowMs, maxFailures }) {
  const buckets = new Map();

  function prune(now) {
    for (const [key, bucket] of buckets) {
      if (now - bucket.firstAt > windowMs) buckets.delete(key);
    }
  }

  return {
    /** 记一次失败 */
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

    /** 成功登录后清零 */
    reset(key) {
      buckets.delete(key);
    },

    /** 是否已经被限流 */
    isBlocked(key) {
      const bucket = buckets.get(key);
      if (!bucket) return false;
      if (Date.now() - bucket.firstAt > windowMs) {
        buckets.delete(key);
        return false;
      }
      return bucket.count >= maxFailures;
    },

    /** 剩余可用次数，给响应文案用 */
    remaining(key) {
      const bucket = buckets.get(key);
      if (!bucket) return maxFailures;
      if (Date.now() - bucket.firstAt > windowMs) return maxFailures;
      return Math.max(0, maxFailures - bucket.count);
    },

    size() {
      return buckets.size;
    },
  };
}

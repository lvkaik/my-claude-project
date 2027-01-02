/**
 * 会话令牌：无状态、HMAC 签名。
 *
 * 令牌形如 `base64url(payload).base64url(hmac)`，payload 是
 * `{ uid, exp, rem }`（用户 ID、到期时间、是否「记住我」）。
 *
 * 为什么不用服务端 session 表：
 *  - 004 的表设计里没有 sessions 表，不为了这个功能额外加一张
 *  - 无状态令牌天然支持「记住我 30 天」，服务端不用存任何东西
 *
 * 代价（README 有详述）：**服务端无法主动吊销**一个已签发的令牌。
 * 用户点了「登出」只能靠前端删 Cookie。若以后要「登出所有设备」，
 * 需要加一张 sessions 表并把令牌里的 uid 换成 sid。
 */
import crypto from 'node:crypto';
import { safeEqual } from './password.js';

const VERSION = 1;

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

/**
 * 签发令牌。
 * @param {{userId: string, expiresAt: number, remember?: boolean}} input
 * @param {string} secret
 * @returns {string}
 */
export function signSession(input, secret) {
  const payload = {
    v: VERSION,
    uid: input.userId,
    exp: input.expiresAt,
    rem: input.remember ? 1 : 0,
  };
  const body = base64url(JSON.stringify(payload));
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

/**
 * 验签并检查有效期。
 * @param {string} token
 * @param {string} secret
 * @param {number} [now] 当前时间戳（毫秒），便于测试注入
 * @returns {{ok: true, payload: object} | {ok: false, reason: string}}
 */
export function verifySession(token, secret, now = Date.now()) {
  if (!token || typeof token !== 'string') return { ok: false, reason: 'missing' };

  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'malformed' };

  const [body, signature] = parts;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEqual(signature, expected)) return { ok: false, reason: 'bad-signature' };

  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (payload.v !== VERSION) return { ok: false, reason: 'bad-version' };
  if (!payload.uid) return { ok: false, reason: 'malformed' };
  if (!Number.isFinite(payload.exp)) return { ok: false, reason: 'malformed' };
  if (payload.exp <= now) return { ok: false, reason: 'expired' };

  return { ok: true, payload };
}

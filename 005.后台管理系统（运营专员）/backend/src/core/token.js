/**
 * 后台会话令牌：无状态、HMAC 签名。
 * 形如 base64url(payload).base64url(hmac)，payload 为 { v, sub, role, exp }。
 *
 * 不新增 sessions 表（PRD C1），因此服务端无法主动吊销令牌；
 * 依靠较短空闲超时（默认 30 分钟）与退出时清 Cookie 控制风险。
 */
import crypto from 'node:crypto';
import { safeEqual } from './password.js';

const VERSION = 1;

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

export function signSession({ username, role, expiresAt }, secret) {
  const payload = { v: VERSION, sub: username, role, exp: expiresAt };
  const body = base64url(JSON.stringify(payload));
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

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
  if (!payload.sub) return { ok: false, reason: 'malformed' };
  if (!Number.isFinite(payload.exp)) return { ok: false, reason: 'malformed' };
  if (payload.exp <= now) return { ok: false, reason: 'expired' };

  return { ok: true, payload };
}

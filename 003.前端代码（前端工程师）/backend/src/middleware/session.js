/**
 * 会话中间件与 Cookie 读写。
 *
 * 会话令牌是无状态的：令牌里带着用户 ID 和到期时间，服务端用 HMAC 验签，
 * 不需要 session 存储。代价是**服务端无法主动吊销**已签发的令牌，
 * 「登出」只能靠前端删 Cookie（详见 src/core/token.js 的注释）。
 */
import { config } from '../config.js';
import { signSession, verifySession } from '../core/token.js';

/**
 * 「有会话」提示 Cookie 的名字。
 *
 * 真正的凭证是 HttpOnly 的 jz_session，JS 读不到。这个 Cookie 不是凭证，
 * 只是一个**存在性提示**：让页面守卫不用等网络请求就能判断要不要跳转登录页
 * （否则每次打开页面都要先藏起来、等一次 /api/auth/me 回来再显示）。
 * 它不含任何敏感信息，XSS 拿到它也换不出会话。
 */
export const STATE_COOKIE_NAME = 'jz_auth_state';

/**
 * 把令牌解到 req.user 上。令牌无效时静默忽略（当成未登录），
 * 不直接报错——过期和没登录对调用方来说是一回事。
 */
export function attachUser(req, res, next) {
  req.user = null;

  const token = req.cookies?.[config.session.cookieName];
  if (token) {
    const result = verifySession(token, config.session.secret);
    if (result.ok) {
      req.user = {
        id: result.payload.uid,
        remember: Boolean(result.payload.rem),
        expiresAt: result.payload.exp,
      };
    }
  }

  next();
}

/** 保护路由：未登录一律 401 */
export function requireUser(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: '未登录或会话已过期', code: 'UNAUTHENTICATED' });
  }
  return next();
}

/**
 * 签发会话 Cookie。
 * @param {import('express').Response} res
 * @param {string} userId
 * @param {boolean} remember 是否勾选「记住我」
 * @returns {{expiresAt: number}} 令牌到期时间（毫秒）
 */
export function issueSession(res, userId, remember) {
  const ttl = remember ? config.session.rememberMs : config.session.ttlMs;
  const expiresAt = Date.now() + ttl;
  const token = signSession({ userId, expiresAt, remember }, config.session.secret);

  const options = {
    httpOnly: true,        // JS 读不到，XSS 也偷不走
    sameSite: 'lax',       // 同源导航带上；跨站 POST 不带
    secure: config.session.secure,  // 生产走 HTTPS 时置 1
    path: '/',
  };

  // 不勾「记住我」时不设 maxAge —— 浏览器关闭即失效，
  // 对应 core/auth.js 里 sessionStorage 的语义。
  if (remember) options.maxAge = ttl;

  res.cookie(config.session.cookieName, token, options);

  // 存在性提示（见 STATE_COOKIE_NAME 的注释）
  res.cookie(STATE_COOKIE_NAME, '1', {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.session.secure,
    path: '/',
    ...(remember ? { maxAge: ttl } : {}),
  });

  return { expiresAt };
}

/** 清掉会话 Cookie（登出） */
export function clearSession(res) {
  const options = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.session.secure,
    path: '/',
  };
  res.clearCookie(config.session.cookieName, options);

  res.clearCookie(STATE_COOKIE_NAME, {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.session.secure,
    path: '/',
  });
}

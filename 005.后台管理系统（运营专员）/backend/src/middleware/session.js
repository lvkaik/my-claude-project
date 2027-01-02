/**
 * 后台会话中间件与 Cookie 读写。
 *
 * 与 003 后端完全隔离：独立 Cookie 名（jz_admin_session），
 * 不复用 C 端 jz_session，C 端用户无法访问后台接口。
 */
import { config } from '../config.js';
import { signSession, verifySession } from '../core/token.js';

/** 把令牌解到 req.admin 上；令牌无效或账号已被移出配置时视为未登录 */
export function attachAdmin(req, res, next) {
  req.admin = null;

  const token = req.cookies?.[config.session.cookieName];
  if (token) {
    const result = verifySession(token, config.session.secret);
    if (result.ok) {
      const account = config.adminAccounts.find((a) => a.username === result.payload.sub);
      if (account) {
        req.admin = {
          username: account.username,
          role: account.role,
          expiresAt: result.payload.exp,
        };
      }
    }
  }

  return next();
}

/** 保护路由：未登录 401；已登录则滑动续期（空闲超时） */
export function requireAdmin(req, res, next) {
  if (!req.admin) {
    return res.status(401).json({ error: '未登录或会话已过期', code: 'UNAUTHENTICATED' });
  }
  issueSession(res, req.admin);
  return next();
}

/** 角色校验：服务端必须再次校验，前端隐藏入口不能替代（PRD FR-A01.5） */
export function requireRole(role) {
  return (req, res, next) => {
    if (!req.admin) {
      return res.status(401).json({ error: '未登录或会话已过期', code: 'UNAUTHENTICATED' });
    }
    if (req.admin.role !== role) {
      return res.status(403).json({ error: '当前角色无权执行该操作', code: 'FORBIDDEN' });
    }
    return next();
  };
}

export function issueSession(res, admin) {
  const expiresAt = Date.now() + config.session.ttlMs;
  const token = signSession(
    { username: admin.username, role: admin.role, expiresAt },
    config.session.secret,
  );

  res.cookie(config.session.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.session.secure,
    path: '/',
    maxAge: config.session.ttlMs,
  });

  res.cookie(config.session.stateCookieName, '1', {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.session.secure,
    path: '/',
    maxAge: config.session.ttlMs,
  });

  return { expiresAt };
}

export function clearSession(res) {
  const base = {
    sameSite: 'lax',
    secure: config.session.secure,
    path: '/',
  };
  res.clearCookie(config.session.cookieName, { ...base, httpOnly: true });
  res.clearCookie(config.session.stateCookieName, { ...base, httpOnly: false });
}

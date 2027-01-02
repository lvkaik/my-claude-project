/**
 * 后台认证路由：/api/admin/login、/me、/logout
 * 管理员账号来自环境变量配置，不入库（PRD C3）。
 */
import { Router } from 'express';

import { config } from '../config.js';
import { hashAdminPassword, verifyAdminPassword } from '../core/password.js';
import { createFailureLimiter } from '../middleware/rate-limit.js';
import {
  issueSession,
  clearSession,
  requireAdmin,
} from '../middleware/session.js';
import { str } from '../core/validate.js';

const router = Router();
const limiter = createFailureLimiter(config.rateLimit);

/** 账号不存在时也走一次 bcrypt，抹平响应时间差 */
const DUMMY_HASH = await hashAdminPassword('jz-admin-dummy-password', config.bcryptRounds);

router.post('/login', async (req, res) => {
  const body = req.body ?? {};
  const username = str(body.username, 60);
  const password = String(body.password ?? '');

  if (!username || !password) {
    return res.status(400).json({ error: '请输入账号和密码', code: 'INVALID_INPUT' });
  }

  if (config.adminAccounts.length === 0) {
    return res.status(503).json({
      error: '后台尚未配置管理员账号，请联系系统管理员',
      code: 'ADMIN_NOT_CONFIGURED',
    });
  }

  const limitKey = `${username}|${req.ip}`;
  if (limiter.isBlocked(limitKey)) {
    return res.status(429).json({
      error: '尝试次数过多，请稍后再试',
      code: 'RATE_LIMITED',
    });
  }

  const account = config.adminAccounts.find((a) => a.username === username);
  if (!account) {
    await verifyAdminPassword(password, DUMMY_HASH);
    limiter.fail(limitKey);
    return res.status(401).json({ error: '账号或密码不正确', code: 'INVALID_CREDENTIALS' });
  }

  const passed = await verifyAdminPassword(password, account.passwordHash);
  if (!passed) {
    limiter.fail(limitKey);
    return res.status(401).json({ error: '账号或密码不正确', code: 'INVALID_CREDENTIALS' });
  }

  limiter.reset(limitKey);
  issueSession(res, account);
  console.log(`[admin-login] ${account.username} role=${account.role} ip=${req.ip}`);

  return res.json({ user: { username: account.username, role: account.role } });
});

router.get('/me', requireAdmin, (req, res) => {
  return res.json({ user: { username: req.admin.username, role: req.admin.role } });
});

router.post('/logout', (req, res) => {
  const who = req.admin?.username || 'anonymous';
  clearSession(res);
  console.log(`[admin-logout] ${who} ip=${req.ip}`);
  return res.json({ ok: true });
});

export default router;

/**
 * 认证路由：/api/auth/*
 *
 *   POST /api/auth/register        注册，返回恢复码（只展示这一次）
 *   POST /api/auth/login           登录，下发会话 Cookie
 *   POST /api/auth/logout          登出，清 Cookie
 *   GET  /api/auth/me              查当前登录用户
 *   POST /api/auth/reset-password  用恢复码重置密码
 *   POST /api/auth/change-password 登录状态下改密码
 *
 * 错误响应统一是 `{ error: '中文提示', code: '机器可读码' }`，
 * 前端直接把 error 显示出来即可。
 */
import crypto from 'node:crypto';
import { Router } from 'express';

import { config } from '../config.js';
import {
  validateUsername,
  validatePassword,
  validateConfirmation,
  validateRecoveryCode,
} from '../core/validate.js';
import { randomSalt, hashSecret, verifySecret } from '../core/password.js';
import { generateRecoveryCode, normalizeRecoveryCode } from '../core/recovery.js';
import {
  findUserByUsername,
  findUserById,
  createUser,
  markLoginSuccess,
  incrementFailedAttempts,
  updateCredentials,
  publicUser,
} from '../data/users.js';
import { seedUserDefaults } from '../data/seed-user.js';
import { withTransaction } from '../db/pool.js';
import { issueSession, clearSession, requireUser } from '../middleware/session.js';
import { createFailureLimiter } from '../middleware/rate-limit.js';

const router = Router();

const limiter = createFailureLimiter(config.rateLimit);

/**
 * 用户不存在时也要走一次 bcrypt，否则响应时间会泄露「这个用户名存在」。
 * 这里的盐是固定的常量，纯粹为了消耗时间。
 */
const DUMMY_SALT = '00000000000000000000000000000000';

function badRequest(res, error, extra = {}) {
  return res.status(400).json({ error, code: 'INVALID_INPUT', ...extra });
}

/* ------------------------------------------------------------------ 注册 */

router.post('/register', async (req, res) => {
  const body = req.body ?? {};
  const username = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  const confirm = body.confirm === undefined ? password : String(body.confirm);
  const remember = body.remember === true;

  const errors = [];
  const usernameError = validateUsername(username);
  if (usernameError) errors.push(usernameError);
  const passwordError = validatePassword(password);
  if (passwordError) errors.push(passwordError);
  const confirmError = validateConfirmation(password, confirm);
  if (confirmError) errors.push(confirmError);

  if (errors.length > 0) {
    return badRequest(res, errors[0], { errors });
  }

  const existing = await findUserByUsername(username);
  if (existing) {
    return res.status(409).json({ error: '该用户名已被注册', code: 'USERNAME_TAKEN' });
  }

  const salt = randomSalt();
  const recoveryCode = generateRecoveryCode();
  const [passwordHash, recoveryHash] = await Promise.all([
    hashSecret(salt, password, config.bcryptRounds),
    hashSecret(salt, normalizeRecoveryCode(recoveryCode), config.bcryptRounds),
  ]);

  const userId = crypto.randomUUID();
  const now = Date.now();

  try {
    await withTransaction(async (conn) => {
      await createUser({ id: userId, username, salt, passwordHash, recoveryHash, now }, conn);
      await seedUserDefaults(userId, now, conn);
    });
  } catch (err) {
    // 并发注册同名：数据库的唯一索引兜住了
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: '该用户名已被注册', code: 'USERNAME_TAKEN' });
    }
    throw err;
  }

  issueSession(res, userId, remember);

  return res.status(201).json({
    user: { id: userId, username, lockEnabled: true, lastLoginAt: null, createdAt: now },
    // 恢复码只在这里返回一次，数据库里只存哈希，之后无法再取回
    recoveryCode,
  });
});

/* ------------------------------------------------------------------ 登录 */

router.post('/login', async (req, res) => {
  const body = req.body ?? {};
  const username = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  const remember = body.remember === true;

  if (!username || !password) {
    return badRequest(res, '请输入用户名和密码');
  }

  const limitKey = `${username}|${req.ip}`;
  if (limiter.isBlocked(limitKey)) {
    return res.status(429).json({
      error: '尝试次数过多，请稍后再试',
      code: 'RATE_LIMITED',
    });
  }

  const user = await findUserByUsername(username);

  if (!user) {
    // 用户不存在：照样做一次哈希，抹平时间差
    await hashSecret(DUMMY_SALT, password, config.bcryptRounds);
    limiter.fail(limitKey);
    return res.status(401).json({ error: '用户名或密码不正确', code: 'INVALID_CREDENTIALS' });
  }

  const passed = await verifySecret(user.salt, password, user.password_hash);
  if (!passed) {
    await incrementFailedAttempts(user.id, Date.now());
    limiter.fail(limitKey);
    return res.status(401).json({ error: '用户名或密码不正确', code: 'INVALID_CREDENTIALS' });
  }

  limiter.reset(limitKey);

  const now = Date.now();
  await markLoginSuccess(
    user.id,
    now,
    remember ? now + config.session.rememberMs : null,
  );

  issueSession(res, user.id, remember);

  return res.json({ user: publicUser(user) });
});

/* ------------------------------------------------------------------ 登出 */

router.post('/logout', (req, res) => {
  clearSession(res);
  return res.json({ ok: true });
});

/* ------------------------------------------------------------ 当前用户 */

router.get('/me', async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: '未登录或会话已过期', code: 'UNAUTHENTICATED' });
  }

  const user = await findUserById(req.user.id);
  if (!user) {
    // 用户被删了，顺手把失效的 Cookie 清掉
    clearSession(res);
    return res.status(401).json({ error: '未登录或会话已过期', code: 'UNAUTHENTICATED' });
  }

  return res.json({ user: publicUser(user) });
});

/* ------------------------------------------------------- 用恢复码重置密码 */

router.post('/reset-password', async (req, res) => {
  const body = req.body ?? {};
  const username = String(body.username ?? '').trim();
  const recoveryCode = String(body.recoveryCode ?? '');
  const password = String(body.password ?? '');
  const confirm = body.confirm === undefined ? password : String(body.confirm);

  const errors = [];
  if (!username) errors.push('请输入用户名');
  const codeError = validateRecoveryCode(recoveryCode);
  if (codeError) errors.push(codeError);
  const passwordError = validatePassword(password);
  if (passwordError) errors.push(passwordError);
  const confirmError = validateConfirmation(password, confirm);
  if (confirmError) errors.push(confirmError);

  if (errors.length > 0) {
    return badRequest(res, errors[0], { errors });
  }

  const user = await findUserByUsername(username);
  if (!user) {
    // 不说「用户不存在」，避免账号枚举
    return res.status(401).json({ error: '用户名或恢复码不正确', code: 'INVALID_CREDENTIALS' });
  }

  const codePassed = await verifySecret(
    user.salt,
    normalizeRecoveryCode(recoveryCode),
    user.recovery_hash,
  );
  if (!codePassed) {
    return res.status(401).json({ error: '用户名或恢复码不正确', code: 'INVALID_CREDENTIALS' });
  }

  const now = Date.now();
  const salt = randomSalt();
  const nextRecoveryCode = generateRecoveryCode();
  const [passwordHash, recoveryHash] = await Promise.all([
    hashSecret(salt, password, config.bcryptRounds),
    hashSecret(salt, normalizeRecoveryCode(nextRecoveryCode), config.bcryptRounds),
  ]);

  await updateCredentials(user.id, { salt, passwordHash, recoveryHash, now });

  // 重置成功后直接给一个新会话，省得用户再输一遍密码
  issueSession(res, user.id, false);

  return res.json({
    user: publicUser(user),
    // 旧恢复码已作废，新码只展示这一次
    recoveryCode: nextRecoveryCode,
  });
});

/* ------------------------------------------------- 校验当前密码（敏感操作） */

router.post('/verify-password', requireUser, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword ?? '');
  if (!currentPassword) {
    return badRequest(res, '请输入当前密码');
  }

  const user = await findUserById(req.user.id);
  if (!user) {
    return res.status(401).json({ error: '未登录或会话已过期', code: 'UNAUTHENTICATED' });
  }

  const full = await findUserByUsername(user.username);
  const passed = await verifySecret(full.salt, currentPassword, full.password_hash);
  if (!passed) {
    return res.status(401).json({ error: '当前密码不正确', code: 'INVALID_CREDENTIALS' });
  }

  return res.json({ ok: true });
});

/* ------------------------------------------------------- 登录状态下改密码 */
router.post('/change-password', requireUser, async (req, res) => {
  const body = req.body ?? {};
  const currentPassword = String(body.currentPassword ?? '');
  const password = String(body.password ?? '');
  const confirm = body.confirm === undefined ? password : String(body.confirm);

  const errors = [];
  if (!currentPassword) errors.push('请输入当前密码');
  const passwordError = validatePassword(password);
  if (passwordError) errors.push(passwordError);
  const confirmError = validateConfirmation(password, confirm);
  if (confirmError) errors.push(confirmError);

  if (errors.length > 0) {
    return badRequest(res, errors[0], { errors });
  }

  const user = await findUserById(req.user.id);
  if (!user) {
    return res.status(401).json({ error: '未登录或会话已过期', code: 'UNAUTHENTICATED' });
  }

  const full = await findUserByUsername(user.username);
  const currentPassed = await verifySecret(full.salt, currentPassword, full.password_hash);
  if (!currentPassed) {
    return res.status(401).json({ error: '当前密码不正确', code: 'INVALID_CREDENTIALS' });
  }

  const now = Date.now();
  const salt = randomSalt();
  const nextRecoveryCode = generateRecoveryCode();
  const [passwordHash, recoveryHash] = await Promise.all([
    hashSecret(salt, password, config.bcryptRounds),
    hashSecret(salt, normalizeRecoveryCode(nextRecoveryCode), config.bcryptRounds),
  ]);

  await updateCredentials(user.id, { salt, passwordHash, recoveryHash, now });

  return res.json({
    user: publicUser(user),
    recoveryCode: nextRecoveryCode,
  });
});

export default router;

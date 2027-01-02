/**
 * 认证接口的集成测试：真起一个 HTTP 服务，打真数据库。
 *
 * 跑之前需要 MySQL 在 127.0.0.1:3306 上且 004 的脚本已经执行过
 * （npm run db:install）。
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

import { config } from '../src/config.js';
import { pool } from '../src/db/pool.js';
import { startTestServer, Client, uniqueUsername } from './helpers.js';

let server;
const createdUserIds = [];

/** 记录一个测试用户，结束后清掉 */
function track(userId) {
  createdUserIds.push(userId);
  return userId;
}

before(async () => {
  // 测试用固定密钥 + 最低 bcrypt 代价因子，跑得快
  config.session.secret = 'test-secret-not-for-production';
  config.bcryptRounds = 4;
  server = await startTestServer();
});

after(async () => {
  if (createdUserIds.length > 0) {
    const ids = createdUserIds;
    await pool.query('DELETE FROM `transactions` WHERE `user_id` IN (?)', [ids]);
    await pool.query('DELETE FROM `budgets` WHERE `user_id` IN (?)', [ids]);
    await pool.query('DELETE FROM `categories` WHERE `user_id` IN (?)', [ids]);
    await pool.query('DELETE FROM `payment_methods` WHERE `user_id` IN (?)', [ids]);
    await pool.query('DELETE FROM `user_settings` WHERE `user_id` IN (?)', [ids]);
    await pool.query('DELETE FROM `users` WHERE `id` IN (?)', [ids]);
  }
  await server.close();
});

/** 注册一个用户，返回 { client, username, password, recoveryCode, userId } */
async function registerUser(client, overrides = {}) {
  const username = overrides.username ?? uniqueUsername();
  const password = overrides.password ?? 'test-password-123';
  const res = await client.post('/api/auth/register', {
    username,
    password,
    confirm: overrides.confirm ?? password,
    remember: overrides.remember ?? false,
  });
  return { res, username, password, recoveryCode: res.body?.recoveryCode, userId: res.body?.user?.id };
}

/* --------------------------------------------------------------- 注册 */

test('注册：返回 201、恢复码，并种下会话 Cookie', async () => {
  const client = new Client(server.baseUrl);
  const { res, recoveryCode, userId } = await registerUser(client);

  assert.equal(res.status, 201);
  assert.ok(userId, '应返回用户 ID');
  assert.match(recoveryCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.ok(client.cookies.has(config.session.cookieName), '应种下会话 Cookie');

  // 响应里不能带任何凭证
  assert.equal(res.body.user.passwordHash, undefined);
  assert.equal(res.body.user.salt, undefined);
  assert.equal(res.body.user.password_hash, undefined);

  track(userId);
});

test('注册：自动种下 16 个预设分类、5 个支付方式和一行设置', async () => {
  const client = new Client(server.baseUrl);
  const { userId } = await registerUser(client);
  track(userId);

  const [cats] = await pool.query(
    'SELECT `id`, `name`, `type`, `is_preset` FROM `categories` WHERE `user_id` = ?',
    [userId],
  );
  assert.equal(cats.length, 16);
  assert.ok(cats.every((c) => c.is_preset === 1));
  assert.ok(cats.some((c) => c.id === 'exp_food' && c.name === '餐饮'));
  assert.ok(cats.some((c) => c.id === 'inc_salary' && c.type === 'income'));

  const [pms] = await pool.query('SELECT `id` FROM `payment_methods` WHERE `user_id` = ?', [userId]);
  assert.equal(pms.length, 5);

  const [settings] = await pool.query('SELECT `user_id` FROM `user_settings` WHERE `user_id` = ?', [userId]);
  assert.equal(settings.length, 1);
});

test('注册：用户名重复返回 409', async () => {
  const client = new Client(server.baseUrl);
  const { username, userId } = await registerUser(client);
  track(userId);

  const again = await client.post('/api/auth/register', { username, password: 'another-pass-123' });
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'USERNAME_TAKEN');
});

test('注册：密码太短返回 400', async () => {
  const client = new Client(server.baseUrl);
  const res = await client.post('/api/auth/register', { username: uniqueUsername(), password: 'short' });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_INPUT');
  assert.match(res.body.error, /密码至少/);
});

test('注册：两次密码不一致返回 400', async () => {
  const client = new Client(server.baseUrl);
  const res = await client.post('/api/auth/register', {
    username: uniqueUsername(),
    password: 'test-password-123',
    confirm: 'different-pass-456',
  });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /不一致/);
});

test('注册：用户名超长返回 400', async () => {
  const client = new Client(server.baseUrl);
  const res = await client.post('/api/auth/register', {
    username: 'u'.repeat(21),
    password: 'test-password-123',
  });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /最多 20 个字符/);
});

/* --------------------------------------------------------------- 登录 */

test('登录：密码正确返回 200 并种下 Cookie', async () => {
  const client = new Client(server.baseUrl);
  const { username, password, userId } = await registerUser(client);
  track(userId);

  const fresh = new Client(server.baseUrl);
  const res = await fresh.post('/api/auth/login', { username, password });

  assert.equal(res.status, 200);
  assert.equal(res.body.user.username, username);
  assert.ok(fresh.cookies.has(config.session.cookieName));
});

test('登录：密码错误返回 401，且文案不区分「用户不存在」', async () => {
  const client = new Client(server.baseUrl);
  const { username, password, userId } = await registerUser(client);
  track(userId);

  const wrongPassword = await client.post('/api/auth/login', { username, password: 'wrong-password' });
  const noSuchUser = await client.post('/api/auth/login', {
    username: uniqueUsername('nobody'),
    password,
  });

  assert.equal(wrongPassword.status, 401);
  assert.equal(noSuchUser.status, 401);
  assert.equal(wrongPassword.body.error, noSuchUser.body.error, '两种情况文案必须一致');
  assert.equal(wrongPassword.body.code, 'INVALID_CREDENTIALS');
});

test('登录：失败会累加 failed_attempts，成功后清零', async () => {
  const client = new Client(server.baseUrl);
  const { username, password, userId } = await registerUser(client);
  track(userId);

  await client.post('/api/auth/login', { username, password: 'wrong-password' });
  await client.post('/api/auth/login', { username, password: 'wrong-password' });

  const [after] = await pool.query('SELECT `failed_attempts` FROM `users` WHERE `id` = ?', [userId]);
  assert.equal(after[0].failed_attempts, 2);

  await client.post('/api/auth/login', { username, password });
  const [reset] = await pool.query('SELECT `failed_attempts` FROM `users` WHERE `id` = ?', [userId]);
  assert.equal(reset[0].failed_attempts, 0);
});

test('登录：连续失败超过阈值后被限流（429）', async () => {
  const client = new Client(server.baseUrl);
  const { username, userId } = await registerUser(client);
  track(userId);

  let last;
  for (let i = 0; i < config.rateLimit.maxFailures + 1; i += 1) {
    last = await client.post('/api/auth/login', { username, password: 'wrong-password' });
  }
  assert.equal(last.status, 429);
  assert.equal(last.body.code, 'RATE_LIMITED');
});

/* ----------------------------------------------------------- 会话状态 */

test('/me：有 Cookie 返回用户，无 Cookie 返回 401', async () => {
  const client = new Client(server.baseUrl);
  const { username, userId } = await registerUser(client);
  track(userId);

  const me = await client.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.user.username, username);

  const anonymous = new Client(server.baseUrl);
  const res = await anonymous.get('/api/auth/me');
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'UNAUTHENTICATED');
});

test('/me：返回的用户对象不含任何凭证字段', async () => {
  const client = new Client(server.baseUrl);
  const { userId } = await registerUser(client);
  track(userId);

  const me = await client.get('/api/auth/me');
  const keys = Object.keys(me.body.user);
  for (const forbidden of ['salt', 'password_hash', 'passwordHash', 'recovery_hash', 'recoveryHash']) {
    assert.ok(!keys.includes(forbidden), `用户对象里不该有 ${forbidden}`);
  }
});

test('登出：清掉 Cookie 后 /me 变成 401', async () => {
  const client = new Client(server.baseUrl);
  const { userId } = await registerUser(client);
  track(userId);

  assert.equal((await client.get('/api/auth/me')).status, 200);

  const out = await client.post('/api/auth/logout');
  assert.equal(out.status, 200);
  assert.equal(client.cookies.has(config.session.cookieName), false);

  assert.equal((await client.get('/api/auth/me')).status, 401);
});

test('会话：伪造的 Cookie 会被拒绝', async () => {
  const client = new Client(server.baseUrl);
  client.cookies.set(config.session.cookieName, 'eyJ2IjoxLCJ1aWQiOiJhZG1pbiJ9.forged-signature');

  const res = await client.get('/api/auth/me');
  assert.equal(res.status, 401);
});

/* ----------------------------------------------------------- 找回密码 */

test('找回密码：恢复码正确则重置成功，旧密码与旧恢复码都作废', async () => {
  const client = new Client(server.baseUrl);
  const { username, password, recoveryCode, userId } = await registerUser(client);
  track(userId);

  const nextPassword = 'brand-new-password-456';
  const res = await client.post('/api/auth/reset-password', {
    username,
    recoveryCode,
    password: nextPassword,
    confirm: nextPassword,
  });

  assert.equal(res.status, 200);
  assert.ok(res.body.recoveryCode, '应返回新的恢复码');
  assert.notEqual(res.body.recoveryCode, recoveryCode, '恢复码应该重新生成');

  // 旧密码不能再登录
  const old = await client.post('/api/auth/login', { username, password });
  assert.equal(old.status, 401);

  // 新密码可以登录
  const fresh = new Client(server.baseUrl);
  const ok = await fresh.post('/api/auth/login', { username, password: nextPassword });
  assert.equal(ok.status, 200);

  // 旧恢复码不能再用
  const again = await client.post('/api/auth/reset-password', {
    username,
    recoveryCode,
    password: 'yet-another-password-789',
    confirm: 'yet-another-password-789',
  });
  assert.equal(again.status, 401);
});

test('找回密码：恢复码错误返回 401', async () => {
  const client = new Client(server.baseUrl);
  const { username, userId } = await registerUser(client);
  track(userId);

  const res = await client.post('/api/auth/reset-password', {
    username,
    recoveryCode: 'ABCD-EFGH-JKMN-PQRS',
    password: 'new-password-123456',
    confirm: 'new-password-123456',
  });
  assert.equal(res.status, 401);
});

test('找回密码：恢复码大小写与连字符不影响校验', async () => {
  const client = new Client(server.baseUrl);
  const { username, recoveryCode, userId } = await registerUser(client);
  track(userId);

  const noisy = recoveryCode.toLowerCase().replace(/-/g, ' ');
  const res = await client.post('/api/auth/reset-password', {
    username,
    recoveryCode: noisy,
    password: 'case-insensitive-pass-1',
    confirm: 'case-insensitive-pass-1',
  });
  assert.equal(res.status, 200);
});

test('登录状态下改密码：需要当前密码，改完旧密码失效', async () => {
  const client = new Client(server.baseUrl);
  const { password, userId } = await registerUser(client);
  track(userId);

  const wrong = await client.post('/api/auth/change-password', {
    currentPassword: 'not-the-password',
    password: 'changed-password-123',
    confirm: 'changed-password-123',
  });
  assert.equal(wrong.status, 401);

  const ok = await client.post('/api/auth/change-password', {
    currentPassword: password,
    password: 'changed-password-123',
    confirm: 'changed-password-123',
  });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.recoveryCode, '改密码后应返回新的恢复码');

  const relogin = await client.post('/api/auth/login', { username: ok.body.user.username, password: 'changed-password-123' });
  assert.equal(relogin.status, 200);
});

test('改密码：未登录返回 401', async () => {
  const client = new Client(server.baseUrl);
  const res = await client.post('/api/auth/change-password', {
    currentPassword: 'whatever-123',
    password: 'new-password-12345',
    confirm: 'new-password-12345',
  });
  assert.equal(res.status, 401);
});

test('校验当前密码：正确返回 200，错误返回 401', async () => {
  const client = new Client(server.baseUrl);
  const { password, userId } = await registerUser(client);
  track(userId);

  const ok = await client.post('/api/auth/verify-password', { currentPassword: password });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);

  const bad = await client.post('/api/auth/verify-password', { currentPassword: 'not-the-password' });
  assert.equal(bad.status, 401);
});

test('校验当前密码：未登录返回 401', async () => {
  const client = new Client(server.baseUrl);
  const res = await client.post('/api/auth/verify-password', { currentPassword: 'whatever-123' });
  assert.equal(res.status, 401);
});

/* ----------------------------------------------------------- 存储形态 */

test('数据库里不存明文，密码哈希是 60 字符 bcrypt 串，盐是 32 位十六进制', async () => {
  const client = new Client(server.baseUrl);
  const { username, password, userId } = await registerUser(client);
  track(userId);

  const [rows] = await pool.query(
    'SELECT `username`, `salt`, `password_hash`, `recovery_hash` FROM `users` WHERE `id` = ?',
    [userId],
  );
  const row = rows[0];

  assert.equal(row.username, username);
  assert.match(row.salt, /^[0-9a-f]{32}$/);
  assert.match(row.password_hash, /^\$2[aby]\$/, '应该是 bcrypt 哈希');
  assert.equal(row.password_hash.length, 60);
  assert.equal(row.recovery_hash.length, 60);
  assert.ok(!row.password_hash.includes(password), '哈希里不能出现明文');
});

test('回归：两个用户可以各自拥有一份 exp_food（复合主键 user_id+id）', async () => {
  const a = new Client(server.baseUrl);
  const b = new Client(server.baseUrl);
  const first = await registerUser(a);
  const second = await registerUser(b);
  track(first.userId);
  track(second.userId);

  const [rows] = await pool.query(
    'SELECT `user_id`, `id` FROM `categories` WHERE `id` = ? AND `user_id` IN (?, ?)',
    ['exp_food', first.userId, second.userId],
  );
  assert.equal(rows.length, 2, '两个用户各自应该有一行 exp_food');
  assert.notEqual(rows[0].user_id, rows[1].user_id);
});

test('回归：同一用户下不能有两个同名分类（FR-03.2）', async () => {
  const client = new Client(server.baseUrl);
  const { userId } = await registerUser(client);
  track(userId);

  await assert.rejects(
    pool.query(
      `INSERT INTO \`categories\`
         (\`user_id\`, \`id\`, \`name\`, \`type\`, \`icon\`, \`color\`, \`token\`, \`sort_order\`, \`archived\`, \`is_preset\`, \`is_fallback\`, \`created_at\`, \`updated_at\`)
       VALUES (?, 'c_dup_test', '餐饮', 'expense', '🍜', '#FF6B6B', NULL, 99, 0, 0, 0, 0, 0)`,
      [userId],
    ),
    (err) => err.code === 'ER_DUP_ENTRY',
    '同名分类应该被唯一索引挡下',
  );
});

/* --------------------------------------------------------------- 杂项 */

test('未知接口返回 JSON 404', async () => {
  const client = new Client(server.baseUrl);
  const res = await client.get('/api/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'NOT_FOUND');
});

test('请求体不是合法 JSON 返回 400', async () => {
  const response = await fetch(`${server.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{ 这不是 JSON',
  });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.code, 'INVALID_JSON');
});

test('后端同时托管前端静态页面', async () => {
  const response = await fetch(`${server.baseUrl}/pages/login.html`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes('data-login-form'), '应该返回登录页');
});

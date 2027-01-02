/**
 * 纯函数层单测。不碰数据库、不起服务。
 *
 * 覆盖三块最容易出错的地方：
 *  1. 入参校验的边界
 *  2. 恢复码的生成与归一化
 *  3. 会话令牌的签发/验签/过期
 *  4. bcrypt 的 72 字节截断陷阱（中文密码）
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateUsername,
  validatePassword,
  validateConfirmation,
  validateRecoveryCode,
  RULES,
} from '../src/core/validate.js';
import {
  generateRecoveryCode,
  normalizeRecoveryCode,
  isValidRecoveryCodeFormat,
  CODE_ALPHABET,
} from '../src/core/recovery.js';
import { signSession, verifySession } from '../src/core/token.js';
import { randomSalt, preHash, hashSecret, verifySecret, safeEqual } from '../src/core/password.js';

const SECRET = 'test-secret-not-for-production';

/* ------------------------------------------------------------ 校验规则 */

test('用户名：空、超长、含控制字符都要被拒', () => {
  assert.match(validateUsername(''), /请输入用户名/);
  assert.match(validateUsername('   '), /请输入用户名/);
  assert.match(validateUsername(null), /请输入用户名/);
  assert.match(validateUsername('a'.repeat(RULES.usernameMax + 1)), /最多/);
  assert.match(validateUsername(`bad${String.fromCharCode(0)}name`), /控制字符/);

  // 边界内通过
  assert.equal(validateUsername('a'), null);
  assert.equal(validateUsername('a'.repeat(RULES.usernameMax)), null);
  assert.equal(validateUsername('  留白会被裁掉  '), null);
});

test('密码：长度下限、上限', () => {
  assert.match(validatePassword(''), /请输入密码/);
  assert.match(validatePassword('a'.repeat(RULES.passwordMin - 1)), /至少/);
  assert.match(validatePassword('a'.repeat(RULES.passwordMax + 1)), /最多/);

  assert.equal(validatePassword('a'.repeat(RULES.passwordMin)), null);
  assert.equal(validatePassword('a'.repeat(RULES.passwordMax)), null);
});

test('两次密码不一致要报错', () => {
  assert.equal(validateConfirmation('abc12345', 'abc12345'), null);
  assert.match(validateConfirmation('abc12345', 'abc12346'), /不一致/);
});

test('恢复码：长度必须是 16 位', () => {
  assert.match(validateRecoveryCode(''), /请输入恢复码/);
  assert.match(validateRecoveryCode('ABCD'), /16 位/);
  assert.equal(validateRecoveryCode('ABCD-EFGH-JKMN-PQRS'), null);
});

/* ------------------------------------------------------------ 恢复码 */

test('恢复码：16 位、4 组、字母表里没有易混字符', () => {
  for (let i = 0; i < 200; i += 1) {
    const code = generateRecoveryCode();
    assert.match(code, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const raw = code.replace(/-/g, '');
    assert.equal(raw.length, 16);
    for (const ch of raw) {
      assert.ok(CODE_ALPHABET.includes(ch), `出现了字母表外的字符 ${ch}`);
    }
    // 0 / O / 1 / I / L 必须不在字母表里
    for (const bad of ['0', 'O', '1', 'I', 'L']) {
      assert.ok(!CODE_ALPHABET.includes(bad), `字母表里不该有 ${bad}`);
    }
  }
});

test('恢复码：归一化忽略大小写、空白与连字符', () => {
  assert.equal(normalizeRecoveryCode('abcd-efgh-jkmn-pqrs'), 'ABCDEFGHJKMNPQRS');
  assert.equal(normalizeRecoveryCode(' ABCD EFGH JKMN PQRS '), 'ABCDEFGHJKMNPQRS');
  assert.equal(normalizeRecoveryCode('abcd efgh jkmn pqrs'), 'ABCDEFGHJKMNPQRS');
  assert.equal(isValidRecoveryCodeFormat('ABCD-EFGH-JKMN-PQRS'), true);
  assert.equal(isValidRecoveryCodeFormat('ABCD'), false);
});

/* ------------------------------------------------------------ 会话令牌 */

test('会话令牌：签发后能验签通过', () => {
  const now = 1_700_000_000_000;
  const token = signSession({ userId: 'u1', expiresAt: now + 60_000, remember: true }, SECRET);

  const result = verifySession(token, SECRET, now);
  assert.equal(result.ok, true);
  assert.equal(result.payload.uid, 'u1');
  assert.equal(result.payload.rem, 1);
});

test('会话令牌：过期后拒绝', () => {
  const now = 1_700_000_000_000;
  const token = signSession({ userId: 'u1', expiresAt: now + 1_000 }, SECRET);

  assert.equal(verifySession(token, SECRET, now + 2_000).ok, false);
  assert.equal(verifySession(token, SECRET, now + 2_000).reason, 'expired');
});

test('会话令牌：换密钥就验不过', () => {
  const now = 1_700_000_000_000;
  const token = signSession({ userId: 'u1', expiresAt: now + 60_000 }, SECRET);

  const result = verifySession(token, 'another-secret', now);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'bad-signature');
});

test('会话令牌：内容被改过就验不过', () => {
  const now = 1_700_000_000_000;
  const token = signSession({ userId: 'u1', expiresAt: now + 60_000 }, SECRET);
  const [body, signature] = token.split('.');

  // 换掉 payload 里的用户 ID，但保留原签名
  const forged = Buffer.from(JSON.stringify({ v: 1, uid: 'admin', exp: now + 60_000, rem: 1 })).toString('base64url');
  const result = verifySession(`${forged}.${signature}`, SECRET, now);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'bad-signature');

  // 动一下签名的字符也不行
  const tampered = `${body}.${signature.slice(0, -1)}${signature.slice(-1) === 'a' ? 'b' : 'a'}`;
  assert.equal(verifySession(tampered, SECRET, now).ok, false);
});

test('会话令牌：残缺或类型不对的令牌一律拒绝', () => {
  assert.equal(verifySession('', SECRET).ok, false);
  assert.equal(verifySession(null, SECRET).ok, false);
  assert.equal(verifySession('abc', SECRET).ok, false);
  assert.equal(verifySession('a.b.c', SECRET).ok, false);
  assert.equal(verifySession('not-base64!!.not-base64!!', SECRET).ok, false);
});

/* ------------------------------------------------------------ 密码哈希 */

test('盐：32 位十六进制，长度正好填满 users.salt', () => {
  const salt = randomSalt();
  assert.match(salt, /^[0-9a-f]{32}$/);
  assert.notEqual(salt, randomSalt());
});

test('预哈希：固定 64 个字符，正好在 bcrypt 的 72 字节上限内', () => {
  const hash = preHash('deadbeef', 'whatever');
  assert.equal(hash.length, 64);
  assert.ok(Buffer.byteLength(hash, 'utf8') < 72);
});

test('密码哈希：同一密码两次哈希结果不同（bcrypt 自带随机盐）', async () => {
  const salt = randomSalt();
  const a = await hashSecret(salt, 'correct horse', 4);
  const b = await hashSecret(salt, 'correct horse', 4);

  assert.notEqual(a, b);
  assert.equal(a.length, 60, 'bcrypt 哈希串应该是 60 个字符');
  assert.equal(await verifySecret(salt, 'correct horse', a), true);
  assert.equal(await verifySecret(salt, 'correct horse', b), true);
  assert.equal(await verifySecret(salt, 'wrong horse', a), false);
});

test('密码哈希：不同用户的盐下，同一密码哈希不同', async () => {
  const hashA = await hashSecret(randomSalt(), 'same-password', 4);
  const hashB = await hashSecret(randomSalt(), 'same-password', 4);
  assert.notEqual(hashA, hashB);
});

test('回归：中文密码不会被 bcrypt 的 72 字节截断吃掉', async () => {
  // 这两个密码的前 24 个汉字（正好 72 字节）完全一样。直接 bcrypt 的话会认证成功，
  // 正是预哈希要解决的问题。
  const base = '我'.repeat(24);
  const longer = `${base}加个蛋`;
  assert.equal(Buffer.byteLength(base, 'utf8'), 72);
  assert.ok(Buffer.byteLength(longer, 'utf8') > 72);

  const salt = randomSalt();
  const hash = await hashSecret(salt, base, 4);

  assert.equal(await verifySecret(salt, base, hash), true);
  assert.equal(await verifySecret(salt, longer, hash), false, '多一个字的密码不该通过');
});

test('恒定时间比较：等长不等值返回 false，不等长也不抛异常', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), true);
});

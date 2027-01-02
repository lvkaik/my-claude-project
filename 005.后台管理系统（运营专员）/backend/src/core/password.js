/**
 * 管理员密码哈希（与 003 后端同一套思路）。
 *
 * 先 sha256 预哈希成 64 字节，再交给 bcrypt：
 * 避免 bcrypt 只看前 72 字节导致超长/中文密码被截断。
 * 管理员账号不入库（PRD C3），哈希保存在服务端环境变量中。
 */
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';

export function preHash(password) {
  return crypto
    .createHash('sha256')
    .update(`jz-admin|${String(password)}`, 'utf8')
    .digest('hex');
}

export function hashAdminPassword(password, rounds) {
  return bcrypt.hash(preHash(password), rounds);
}

export function verifyAdminPassword(password, hash) {
  if (!hash) return Promise.resolve(false);
  return bcrypt.compare(preHash(password), hash);
}

/** 恒定时间比较，用于会话令牌验签 */
export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

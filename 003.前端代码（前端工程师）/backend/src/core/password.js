/**
 * 密码与恢复码的哈希（纯逻辑，bcrypt 是唯一有 I/O 依赖的一环）。
 *
 * ## 为什么不是「直接 bcrypt(password)」
 *
 * bcrypt 只看输入的**前 72 字节**，超出就静默截断。这对中文密码是个实打实的
 * bug：'我今天中午吃了拉面' 和 '我今天中午吃了拉面加个蛋' 的前 24 个汉字
 * （72 字节）完全一样，两个不同的密码会互相认证成功。
 *
 * 所以先把密码压成固定长度再交给 bcrypt：
 *
 *     preHash = sha256(salt + '|' + secret)   → 64 个十六进制字符 = 64 字节
 *     hash    = bcrypt(preHash)
 *
 * 64 字节 < 72 字节，不会被截断。
 *
 * ## 为什么盐要拼在前面
 *
 * `users.salt` 是每用户独立的随机值，存在 users 表里。它让同一密码在不同用户
 * 下产生完全不同的哈希，也保证数据库里出现两行相同密码哈希时能立刻发现。
 *
 * 需要说明白：salt 和 hash 在同一行，所以**它不构成真正的安全边界**——
 * 整表泄露时攻击者两者都拿得到。它真正的价值是让 users.salt 这一列
 * 不是摆设，以及保证 password 与 recovery 两条链路的输入域不同。
 */
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';

/**
 * 生成盐：16 字节随机数，十六进制 32 字符。
 * 对齐 core/auth.js 的 randomHex(16)，也正好填满 users.salt VARCHAR(32)。
 */
export function randomSalt() {
  return crypto.randomBytes(16).toString('hex');
}

/**
 * 把「盐 + 明文」压成固定长度（64 字节）的预哈希。
 * @param {string} salt
 * @param {string} secret 明文密码或恢复码
 * @returns {string} 64 个十六进制字符
 */
export function preHash(salt, secret) {
  return crypto
    .createHash('sha256')
    .update(`${salt}|${secret}`, 'utf8')
    .digest('hex');
}

/**
 * 生成哈希。
 * @param {string} salt
 * @param {string} secret
 * @param {number} rounds bcrypt 代价因子
 * @returns {Promise<string>} 60 字符的 bcrypt 串，正好塞进 users.password_hash VARCHAR(64)
 */
export function hashSecret(salt, secret, rounds) {
  return bcrypt.hash(preHash(salt, secret), rounds);
}

/**
 * 校验明文是否对得上哈希。
 * bcrypt.compare 自带恒定时间比较。
 * @returns {Promise<boolean>}
 */
export function verifySecret(salt, secret, hash) {
  if (!hash) return Promise.resolve(false);
  return bcrypt.compare(preHash(salt, secret), hash);
}

/**
 * 恒定时间比较两个等长字符串，用于会话令牌验签。
 */
export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

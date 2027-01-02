/**
 * 恢复码（找回密码的唯一途径）。
 *
 * 与前端 core/auth.js 的规则保持一致：
 *  - 16 个字符，4 组用连字符隔开（XXXX-XXXX-XXXX-XXXX）
 *  - 字母表去掉了 0 / O / 1 / I / L 等手抄容易认错的字符
 *  - 校验时忽略大小写、空白与连字符
 *
 * 与前端唯一的差别：这里用 crypto.randomInt 取随机数（内部做拒绝采样，
 * 没有取模偏置），前端的 `bytes[j] % 29` 是有偏的。
 */
import crypto from 'node:crypto';

/** 去掉 0 / O / 1 / I / L */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** 归一化：忽略大小写、空白与连字符 */
export function normalizeRecoveryCode(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * 生成一个恢复码。
 * @returns {string} 形如 'ABCD-EFGH-JKMN-PQRS'
 */
export function generateRecoveryCode() {
  let raw = '';
  for (let i = 0; i < 16; i += 1) {
    raw += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return raw.match(/.{4}/g).join('-');
}

/**
 * 格式是否正确（不检查是否匹配某个账号）。
 */
export function isValidRecoveryCodeFormat(input) {
  return normalizeRecoveryCode(input).length === 16;
}

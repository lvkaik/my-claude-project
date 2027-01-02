/**
 * 生成管理员密码哈希，供 .env 的 ADMIN_ACCOUNTS 使用。
 *
 * 用法：
 *   node scripts/hash-password.js <明文密码>
 *
 * 与 003 后端一致：先 sha256 预哈希，再交给 bcrypt，避免 bcrypt 72 字节截断。
 */
import { hashAdminPassword } from '../src/core/password.js';
import { config } from '../src/config.js';

const password = process.argv[2];
if (!password) {
  console.error('用法：node scripts/hash-password.js <明文密码>');
  process.exit(1);
}

const hash = await hashAdminPassword(password, config.bcryptRounds);
console.log(hash);

/**
 * users 表的数据访问层。
 *
 * 约定：
 *  - 所有查询都带 `user_id` 条件（PRD §7.7 不建外键，隔离由应用层保证）
 *  - 返回给上层的对象只含公开字段，salt / *_hash 一律不外泄
 *  - 时间戳一律是 UTC 毫秒（PRD §7.1）
 */
import { pool } from '../db/pool.js';

/** 带凭证的完整行，只在服务端内部流转 */
export async function findUserByUsername(username) {
  const [rows] = await pool.execute(
    `SELECT \`id\`, \`username\`, \`salt\`, \`password_hash\`, \`recovery_hash\`,
            \`lock_enabled\`, \`failed_attempts\`, \`last_login_at\`, \`created_at\`, \`updated_at\`
       FROM \`users\`
      WHERE \`username\` = ?
      LIMIT 1`,
    [username],
  );
  return rows[0] ?? null;
}

/** 公开信息，不含任何凭证 */
export async function findUserById(id) {
  const [rows] = await pool.execute(
    `SELECT \`id\`, \`username\`, \`lock_enabled\`, \`last_login_at\`, \`created_at\`, \`updated_at\`
       FROM \`users\`
      WHERE \`id\` = ?
      LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

/**
 * 新建用户。
 * @param {{id: string, username: string, salt: string, passwordHash: string, recoveryHash: string, now: number}} input
 */
export async function createUser(input, conn = pool) {
  await conn.execute(
    `INSERT INTO \`users\`
       (\`id\`, \`username\`, \`salt\`, \`password_hash\`, \`recovery_hash\`,
        \`lock_enabled\`, \`failed_attempts\`, \`created_at\`, \`updated_at\`)
     VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)`,
    [input.id, input.username, input.salt, input.passwordHash, input.recoveryHash, input.now, input.now],
  );
}

/** 登录成功：清零失败计数、记登录时间、记「记住我」到期时间 */
export async function markLoginSuccess(id, now, rememberUntil, conn = pool) {
  await conn.execute(
    `UPDATE \`users\`
        SET \`failed_attempts\` = 0,
            \`last_login_at\`   = ?,
            \`remember_until\`  = ?,
            \`updated_at\`      = ?
      WHERE \`id\` = ?`,
    [now, rememberUntil, now, id],
  );
}

/** 登录失败：失败计数 +1 */
export async function incrementFailedAttempts(id, now, conn = pool) {
  await conn.execute(
    'UPDATE `users` SET `failed_attempts` = `failed_attempts` + 1, `updated_at` = ? WHERE `id` = ?',
    [now, id],
  );
}

/**
 * 重置凭证（改密码 / 用恢复码重置）。恢复码一并作废并重新生成。
 */
export async function updateCredentials(id, { salt, passwordHash, recoveryHash, now }, conn = pool) {
  await conn.execute(
    `UPDATE \`users\`
        SET \`salt\`           = ?,
            \`password_hash\`  = ?,
            \`recovery_hash\`  = ?,
            \`failed_attempts\` = 0,
            \`updated_at\`     = ?
      WHERE \`id\` = ?`,
    [salt, passwordHash, recoveryHash, now, id],
  );
}

/**
 * 对外暴露的用户对象。
 * 绝不含 salt / password_hash / recovery_hash。
 */
export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    lockEnabled: Boolean(row.lock_enabled),
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at,
  };
}

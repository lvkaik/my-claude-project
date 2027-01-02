/**
 * 新用户的默认数据播种。
 *
 * 注册时给用户铺一套和演示账本一样的预设分类、预设支付方式、设置行——
 * 否则新账号进来是个空壳，前端连「餐饮」都没有。
 *
 * 走的是 core/stats.js 认的那套 ID（exp_food 等），前端不用改。
 */
import { PRESET_CATEGORIES, PRESET_PAYMENT_METHODS } from './preset-catalog.js';

/**
 * 批量插入。mysql2 的 `VALUES ?` 数组展开只在 query（文本协议）下可靠，
 * 这里显式拼占位符，两种协议都不会出问题。
 */
async function bulkInsert(conn, table, columns, rows) {
  if (!rows.length) return;
  const placeholders = rows.map(() => `(${columns.map(() => '?').join(', ')})`).join(', ');
  const params = rows.flat();
  await conn.query(
    `INSERT INTO \`${table}\` (${columns.map((c) => `\`${c}\``).join(', ')}) VALUES ${placeholders}`,
    params,
  );
}

/**
 * 给一个新用户铺好默认数据。必须在事务里调用。
 * @param {string} userId
 * @param {number} now UTC 毫秒
 * @param {import('mysql2/promise').PoolConnection} conn
 */
export async function seedUserDefaults(userId, now, conn) {
  await bulkInsert(
    conn,
    'categories',
    ['user_id', 'id', 'name', 'type', 'icon', 'color', 'token', 'sort_order', 'archived', 'is_preset', 'is_fallback', 'created_at', 'updated_at'],
    PRESET_CATEGORIES.map((c) => [
      userId, c.id, c.name, c.type, c.icon, c.color, c.token,
      c.sortOrder, 0, 1, c.isFallback ? 1 : 0, now, now,
    ]),
  );

  await bulkInsert(
    conn,
    'payment_methods',
    ['user_id', 'id', 'name', 'icon', 'sort_order', 'archived', 'created_at', 'updated_at'],
    PRESET_PAYMENT_METHODS.map((p) => [
      userId, p.id, p.name, p.icon, p.sortOrder, 0, now, now,
    ]),
  );

  // 设置行：每用户一行（PRD §7.5）。其余列走数据库默认值。
  await conn.execute(
    'INSERT INTO `user_settings` (`user_id`, `created_at`, `updated_at`) VALUES (?, ?, ?)',
    [userId, now, now],
  );
}

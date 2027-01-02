/**
 * MySQL 连接池。
 *
 * 两个容易踩的连接参数：
 *
 *  · `dateStrings: true` —— DATE 列原样返回 'YYYY-MM-DD' 字符串。
 *    mysql2 默认会把 DATE 转成 JS Date（本地时区午夜），跨时区时会偏移一天，
 *    正是 CLAUDE.md 提到的「禁止 new Date('2026-12-30')」那类坑。
 *
 *  · `supportBigNumbers: true` —— BIGINT 在安全整数范围内返回 Number，
 *    超出才返回 String。amount_cents 最大 9999999999，远在安全范围内。
 */
import mysql from 'mysql2/promise';
import { config } from '../config.js';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  charset: 'utf8mb4',
  supportBigNumbers: true,
  dateStrings: true,
  timezone: 'Z',
});

/** 探活：启动时确认连得上、库存在 */
export async function ping() {
  const [rows] = await pool.query('SELECT VERSION() AS version, DATABASE() AS db');
  return rows[0];
}

/**
 * 在一个事务里跑 fn。fn 收到一个带连接的对象。
 * PRD §7.7 不建外键，所以引用完整性靠应用层保证——这类「多表一起写」
 * 的操作用事务兜底是应用层该做的事。
 */
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function closePool() {
  await pool.end();
}

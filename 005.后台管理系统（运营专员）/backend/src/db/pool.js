/**
 * MySQL 连接池。
 *
 * 与 003 后端保持同一套连接参数：
 *  · dateStrings: true —— DATE 列原样返回 'YYYY-MM-DD' 字符串，避免跨时区偏移一天
 *  · supportBigNumbers: true —— BIGINT 在安全范围内返回 Number，超出返回 String
 *  · 后台严格只读：本服务不提供任何写 SQL（PRD C1 / C2 / D1）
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
  // 与 004 库表的排序规则保持一致，避免视图派生列与字符串字面量比较时报 collation 错误
  charset: 'utf8mb4_0900_ai_ci',
  supportBigNumbers: true,
  dateStrings: true,
  timezone: 'Z',
});

/** 探活：启动时确认连得上、库存在 */
export async function ping() {
  const [rows] = await pool.query('SELECT VERSION() AS version, DATABASE() AS db');
  return rows[0];
}

export async function closePool() {
  await pool.end();
}

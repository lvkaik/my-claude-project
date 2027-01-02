/**
 * 安装数据库：按顺序执行 004 里的三个脚本。
 *
 *   npm run db:install
 *
 * 等价于在 004 目录里依次跑
 *   mysql … < 001_schema.sql && mysql … < 002_seed.sql && mysql … < 003_views.sql
 * 区别是不用装 mysql 客户端，脚本本身用 mysql2 跑。
 *
 * 三个脚本都是幂等的，重复执行安全。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';

import { config, DB_SCRIPTS_DIR } from '../src/config.js';

const FILES = ['001_schema.sql', '002_seed.sql', '003_views.sql'];

const conn = await mysql.createConnection({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  multipleStatements: true,
  charset: 'utf8mb4',
  // 建库阶段还没指定库名，这里不要带 database
});

try {
  for (const file of FILES) {
    const filePath = path.join(DB_SCRIPTS_DIR, file);
    const sql = await fs.readFile(filePath, 'utf8');
    await conn.query(sql);
    console.log(`✓ ${file}`);
  }
  console.log('\n数据库安装完成。');
} catch (err) {
  console.error('✗ 安装失败：', err.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}

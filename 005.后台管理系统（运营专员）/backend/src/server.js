/**
 * 服务入口。
 *
 * 启动前检查：
 *  1. 会话密钥 —— 生产环境未配置拒绝启动
 *  2. 管理员账号 —— 生产环境未配置拒绝启动（PRD FR-A01.6）
 *  3. 数据库连接 —— 连不上直接报错退出
 */
import crypto from 'node:crypto';
import { config } from './config.js';
import { createApp } from './app.js';
import { ping, closePool } from './db/pool.js';

function checkAuthConfig() {
  if (!config.session.secret) {
    if (config.isProduction) {
      console.error('缺少 SESSION_SECRET，生产环境拒绝启动。');
      console.error('生成一个：node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
      process.exit(1);
    }
    config.session.secret = crypto.randomBytes(32).toString('hex');
    console.warn('[warn] 未设置 SESSION_SECRET，已生成临时密钥。重启服务会让所有会话失效。');
  }

  if (config.adminAccounts.length === 0) {
    if (config.isProduction) {
      console.error('缺少 ADMIN_ACCOUNTS 或配置非法，生产环境拒绝启动。');
      process.exit(1);
    }
    console.warn('[warn] 未配置管理员账号（ADMIN_ACCOUNTS），当前无法登录后台。');
  }
}

async function main() {
  checkAuthConfig();

  try {
    const info = await ping();
    console.log(`[db] 已连接 ${info.db}（MySQL ${info.version}），后台以只读方式访问`);
  } catch (err) {
    console.error('[db] 连接失败：', err.message);
    console.error(`     检查 ${config.db.host}:${config.db.port} 上是否有 MySQL，以及 .env 里的 DB_* 配置。`);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    console.log(`[http] 简账后台管理系统已启动  http://${config.host}:${config.port}`);
    console.log(`[http] 前端页面同源托管在同一个端口，直接打开上面的地址即可。`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[http] 端口 ${config.port} 已被占用。改 PORT 环境变量或停掉占用进程。`);
      process.exit(1);
    }
    throw err;
  });

  const shutdown = async (signal) => {
    console.log(`\n[http] 收到 ${signal}，正在关闭…`);
    server.close(async () => {
      await closePool();
      console.log('[http] 已关闭');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});

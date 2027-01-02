/**
 * 配置：全部来自环境变量，不读任何配置文件。
 *
 * 用 Node 22 内置的 `--env-file-if-exists=.env` 加载本地环境变量，
 * 所以不需要 dotenv 依赖（见 package.json 的 scripts）。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** backend/ 目录 */
export const BACKEND_DIR = path.resolve(here, '..');
/** 仓库根目录 */
export const REPO_DIR = path.resolve(BACKEND_DIR, '../..');
/** 前端静态资源目录：003.前端代码（前端工程师）/frontend */
export const FRONTEND_DIR = path.resolve(BACKEND_DIR, '../frontend');
/** 数据库脚本目录：004.数据库脚本（数据库管理员DBA） */
export const DB_SCRIPTS_DIR = path.join(REPO_DIR, '004.数据库脚本（数据库管理员DBA）');

function int(value, fallback) {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

function list(value) {
  return String(value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',

  host: process.env.HOST || '127.0.0.1',
  port: int(process.env.PORT, 3000),

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: int(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? 'root',
    database: process.env.DB_NAME || 'jz',
    connectionLimit: int(process.env.DB_POOL_SIZE, 10),
  },

  session: {
    /** 签名密钥。生产环境必须显式设置，否则每次重启都会让所有人掉线。 */
    secret: process.env.SESSION_SECRET || '',
    cookieName: process.env.SESSION_COOKIE_NAME || 'jz_session',
    /** 未勾选「记住我」时的会话有效期 */
    ttlMs: int(process.env.SESSION_TTL_MS, 12 * 60 * 60 * 1000),
    /** 勾选「记住我」时的有效期，对应 core/auth.js 的 REMEMBER_DAYS = 30 */
    rememberMs: int(process.env.SESSION_REMEMBER_MS, 30 * 24 * 60 * 60 * 1000),
    /** 生产环境走 HTTPS 时应为 1（浏览器只允许 HTTPS 页面设置 Secure Cookie） */
    secure: process.env.SESSION_COOKIE_SECURE === '1',
  },

  /** bcrypt 代价因子。10 ≈ 每次哈希 60~100ms，够用且不拖慢本地开发 */
  bcryptRounds: int(process.env.BCRYPT_ROUNDS, 10),

  /** 允许跨域的前端来源（开发时前端可能跑在 4173 端口的静态服务器上） */
  corsOrigins: list(process.env.CORS_ORIGINS || 'http://127.0.0.1:4173,http://localhost:4173'),

  /** 登录失败限流：同一用户名/IP 在窗口内失败超过阈值就拒绝 */
  rateLimit: {
    windowMs: int(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    maxFailures: int(process.env.RATE_LIMIT_MAX_FAILURES, 5),
  },
};

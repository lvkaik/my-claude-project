/**
 * 配置：全部来自环境变量，不读任何配置文件。
 *
 * 与 003 后端保持一致，使用 Node 22 内置的 `--env-file-if-exists=.env`
 * 加载本地环境变量，不需要 dotenv 依赖。
 *
 * 管理员账号不入库（PRD C3）：由 ADMIN_ACCOUNTS 环境变量提供，
 * 格式为 JSON 数组：[{"username":"admin","passwordHash":"$2b$...","role":"admin"}]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** backend/ 目录 */
export const BACKEND_DIR = path.resolve(here, '..');
/** 仓库根目录 */
export const REPO_DIR = path.resolve(BACKEND_DIR, '../..');
/** 前端静态资源目录：005.后台管理系统（运营专员）/frontend */
export const FRONTEND_DIR = path.resolve(BACKEND_DIR, '../frontend');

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

/** 解析管理员账号配置；配置非法时返回空数组，由启动流程决定是否拒绝启动 */
function parseAdminAccounts(raw) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error('[config] ADMIN_ACCOUNTS 不是合法 JSON，已忽略管理员配置。');
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const seen = new Set();
  const accounts = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const username = String(item.username ?? '').trim();
    const passwordHash = String(item.passwordHash ?? '').trim();
    const role = item.role === 'admin' ? 'admin' : 'viewer';
    if (!username || !passwordHash || seen.has(username)) continue;
    if (!/^\$2[aby]\$/.test(passwordHash)) {
      console.error(`[config] 管理员 ${username} 的密码哈希格式不正确，已忽略。`);
      continue;
    }
    seen.add(username);
    accounts.push({ username, passwordHash, role });
  }
  return accounts;
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',

  host: process.env.HOST || '127.0.0.1',
  port: int(process.env.PORT, 3100),

  /** 统计与展示统一使用的业务时区（PRD §8 / Q5） */
  timezone: process.env.APP_TIMEZONE || 'Asia/Shanghai',

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: int(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? 'root',
    database: process.env.DB_NAME || 'jz',
    connectionLimit: int(process.env.DB_POOL_SIZE, 10),
  },

  session: {
    /** 签名密钥。生产环境必须显式设置 */
    secret: process.env.SESSION_SECRET || '',
    cookieName: process.env.SESSION_COOKIE_NAME || 'jz_admin_session',
    /** 非凭证的存在性提示 Cookie，供前端守卫同步判断（与 003 的 jz_auth_state 同思路） */
    stateCookieName: process.env.SESSION_STATE_COOKIE_NAME || 'jz_admin_state',
    /** 空闲超时：默认 30 分钟（PRD FR-A01.3） */
    ttlMs: int(process.env.SESSION_TTL_MS, 30 * 60 * 1000),
    /** 生产环境走 HTTPS 时应为 1 */
    secure: process.env.SESSION_COOKIE_SECURE === '1',
  },

  bcryptRounds: int(process.env.BCRYPT_ROUNDS, 10),

  /** 管理员账号配置（不入库） */
  adminAccounts: parseAdminAccounts(process.env.ADMIN_ACCOUNTS),

  corsOrigins: list(process.env.CORS_ORIGINS || 'http://127.0.0.1:4180,http://localhost:4180'),

  /** 登录失败限流：同一账号/IP 在窗口内失败达到阈值即拒绝 */
  rateLimit: {
    windowMs: int(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    maxFailures: int(process.env.RATE_LIMIT_MAX_FAILURES, 5),
  },

  /** 导出限制（PRD FR-A08.4 / FR-A08.8） */
  export: {
    maxRows: int(process.env.EXPORT_MAX_ROWS, 10000),
    perMinute: int(process.env.EXPORT_RATE_PER_MINUTE, 10),
  },
};

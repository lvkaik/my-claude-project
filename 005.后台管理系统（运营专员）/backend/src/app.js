/**
 * Express 应用装配。
 *
 * 路由顺序：
 *   1. 安全响应头 + 可选 CORS（开发时独立静态服务器才用得上）
 *   2. body 解析（16KB）+ Cookie 解析 + 管理员会话解包
 *   3. /api/health
 *   4. /api/admin 认证路由（登录/登出/当前账号）
 *   5. /api/admin 受保护只读数据路由（统一 requireAdmin）
 *   6. 前端静态资源（同源托管，无需 CORS）
 *   7. 404 与统一错误处理
 */
import path from 'node:path';
import express, { Router } from 'express';
import cookieParser from 'cookie-parser';

import { config, FRONTEND_DIR } from './config.js';
import { attachAdmin, requireAdmin } from './middleware/session.js';
import authRoutes from './routes/auth.js';
import overviewRoutes from './routes/overview.js';
import usersRoutes from './routes/users.js';
import transactionsRoutes from './routes/transactions.js';
import statisticsRoutes from './routes/statistics.js';
import budgetsRoutes from './routes/budgets.js';
import dataRoutes from './routes/data.js';
import exportRoutes from './routes/export.js';

function corsMiddleware(req, res, next) {
  const origin = req.headers.origin;
  if (origin && config.corsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: '请求体不是合法 JSON', code: 'INVALID_JSON' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: '请求体过大', code: 'PAYLOAD_TOO_LARGE' });
  }

  const status = err?.status || err?.statusCode || 500;
  if (status >= 500) {
    console.error('[error]', req.method, req.originalUrl, err);
  }

  return res.status(status).json({
    error: status >= 500 ? '服务器内部错误' : (err?.message || '请求失败'),
    code: err?.code || 'INTERNAL_ERROR',
  });
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use(corsMiddleware);
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  app.use(attachAdmin);

  app.get('/api/health', async (req, res) => {
    res.json({ ok: true, time: Date.now() });
  });

  // 浏览器默认图标请求回退到 SVG 图标，避免控制台出现 404 噪音
  app.get('/favicon.ico', (req, res) => {
    res.type('image/svg+xml').sendFile(path.join(FRONTEND_DIR, 'favicon.svg'));
  });

  // 认证路由（登录/登出无需登录；/me 路由内部单独校验）
  app.use('/api/admin', authRoutes);

  // 受保护的只读数据路由：统一挂一次 requireAdmin，避免同一请求重复验签与重发 Cookie
  const protectedAdmin = Router();
  protectedAdmin.use(requireAdmin);
  protectedAdmin.use(overviewRoutes);
  protectedAdmin.use(usersRoutes);
  protectedAdmin.use(transactionsRoutes);
  protectedAdmin.use(statisticsRoutes);
  protectedAdmin.use(budgetsRoutes);
  protectedAdmin.use(dataRoutes);
  protectedAdmin.use(exportRoutes);
  app.use('/api/admin', protectedAdmin);

  app.use('/api', (req, res) => {
    res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' });
  });

  app.use(
    express.static(FRONTEND_DIR, {
      index: 'index.html',
      extensions: ['html'],
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' });
    }
    return res.status(404).sendFile(path.join(FRONTEND_DIR, '404.html'));
  });

  app.use(errorHandler);

  return app;
}

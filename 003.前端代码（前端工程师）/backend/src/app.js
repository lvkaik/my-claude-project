/**
 * Express 应用装配。
 *
 * 路由顺序：
 *   1. CORS（只在开发时跨端口访问才用得上）
 *   2. body 解析（限大小）
 *   3. Cookie 解析 + 会话解包
 *   4. /api/*
 *   5. 前端静态资源（同一端口、同源，前端调 API 不用管 CORS）
 *   6. 404 与错误处理
 *
 * 单独抽成 createApp() 是为了让测试能直接拿到一个 app 实例，
 * 用 app.listen(0) 起一个随机端口去打，不跟开发服务器抢端口。
 */
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';

import { config, FRONTEND_DIR } from './config.js';
import authRoutes from './routes/auth.js';
import { attachUser } from './middleware/session.js';

/**
 * 「本页面由后端托管」的标记 Cookie 的名字。
 * 前端 core/auth-gateway.js 会读它来判断该用服务端账号还是本机应用锁。
 */
export const BACKEND_MARKER_COOKIE = 'jz_backend';

/**
 * 开发时前端可能跑在 4173 的静态服务器上（python3 -m http.server）。
 * 同源部署时这段是空转。
 */
function corsMiddleware(req, res, next) {
  const origin = req.headers.origin;
  if (origin && config.corsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  }

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
}

/** 统一的错误处理：500 不把内部细节吐给客户端 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // express.json() 解析失败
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
    error: status >= 500 ? '服务器内部错误' : err.message,
    code: err?.code || 'INTERNAL_ERROR',
  });
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // 只有在真的部署在反向代理后面时才信任 X-Forwarded-For，
  // 否则 req.ip 会被伪造，限流就形同虚设。
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

  app.use(corsMiddleware);
  // PRD FR-09.13「对全部字段做严格校验」：请求体限制 16KB，够用且能挡滥用
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  app.use(attachUser);

  // 标记「这些页面是后端托管的」。
  // 前端据此判断该走服务端账号体系还是本地的应用锁——见
  // frontend/assets/js/core/auth-gateway.js 的 resolveMode()。
  // 这个 Cookie 不含任何信息，只是「同源有后端」的信号。
  app.use((req, res, next) => {
    if (req.cookies?.[BACKEND_MARKER_COOKIE] !== '1') {
      res.cookie(BACKEND_MARKER_COOKIE, '1', {
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
      });
    }
    next();
  });

  app.get('/api/health', async (req, res) => {
    res.json({ ok: true, time: Date.now() });
  });

  app.use('/api/auth', authRoutes);

  // /api 下未命中的路径统一返回 JSON 404，不要掉进静态资源
  app.use('/api', (req, res) => {
    res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' });
  });

  // 前端静态资源。同源部署时前端调 /api/* 不需要 CORS，也不需要预检。
  app.use(
    express.static(FRONTEND_DIR, {
      index: 'index.html',
      extensions: ['html'],
      setHeaders(res, filePath) {
        // 原型阶段不缓存，改完刷新就能看到
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  // 静态资源也没命中：给一个明确的 404 页面
  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' });
    }
    res.status(404).sendFile(path.join(FRONTEND_DIR, 'index.html'));
  });

  app.use(errorHandler);

  return app;
}

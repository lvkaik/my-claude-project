/**
 * 测试用的起服务helper。
 *
 * 用 app.listen(0) 拿一个随机端口，不跟开发服务器抢端口，
 * 也不需要 supertest 之类的额外依赖——Node 自带的 fetch 就够。
 */
import { createApp } from '../src/app.js';
import { closePool } from '../src/db/pool.js';
import { config } from '../src/config.js';

export async function startTestServer() {
  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await closePool();
    },
  };
}

/**
 * 带 Cookie 罐的 HTTP 客户端。
 * Node 的 fetch 没有 Cookie 罐，得自己存 set-cookie、请求时回传。
 */
export class Client {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  get cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async request(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size > 0) headers.Cookie = this.cookieHeader;

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      redirect: 'manual',
    });

    for (const raw of response.headers.getSetCookie?.() ?? []) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      // 空值或过期时间 = 服务端在删 Cookie
      if (value === '' || /expires=thu, 01 jan 1970/i.test(raw)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }

    const text = await response.text();
    let body = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    return { status: response.status, body, headers: response.headers };
  }

  get(path) {
    return this.request(path);
  }

  post(path, body) {
    return this.request(path, { method: 'POST', body });
  }
}

/** 造一个不会撞名的测试用户名（上限 20 字符） */
export function uniqueUsername(prefix = 'tester') {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 20);
}

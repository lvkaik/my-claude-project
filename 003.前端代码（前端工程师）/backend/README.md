# 简账 · 后端（注册 / 登录 / 会话）

Express 5 + MySQL 8+，纯 JavaScript，无构建步骤、无 TypeScript。

**规格来源**：`001.产品PRD（产品经理）/个人记账产品PRD-v1.0.md`
**数据库设计**：`004.数据库脚本（数据库管理员DBA）/`
**前端**：`003.前端代码（前端工程师）/frontend/`

---

## 〇、先说清楚：这份后端和 PRD 的关系

PRD §5.3 有一行明确写着「**云端账号体系 / 注册登录**——违背本地优先定位，是最大的隐私与成本来源」，
FR-09.11（P0）也写着「全部数据仅存储在浏览器本地，不发起任何包含用户数据的网络请求」。

现在做的这版后端，**只把「身份认证」这一件事搬到了服务端**：

| 环节 | 还在本机吗 | 说明 |
| --- | --- | --- |
| 用户名 / 密码 / 恢复码 | ❌ 上了服务端 | bcrypt 加盐哈希后存 MySQL，明文不落库 |
| 账本、分类、预算、设置 | ✅ 仍在本机 | 前端继续读 `data/mock.js` / `data/store.js`，一个字节都没上传 |

这样对 PRD 的冲击最小：本地优先的产品形态、离线可用、数据在自己手里，全部保留；
变的只是「钥匙」从本机密码锁换成了服务端账号。**后续把账本数据也上云，是另一个独立的工程**，
不在本次范围内。

前端保留了**本机应用锁**这条老路（`core/auth.js` 原样未改）。后端不开、或前端用独立静态服务器跑，
行为和改造前完全一样（见「前端接入」一节）。

---

## 一、快速开始

```bash
cd "003.前端代码（前端工程师）/backend"

npm install                       # 装依赖（express / mysql2 / bcrypt / cookie-parser）
cp .env.example .env              # 按需改；至少把 SESSION_SECRET 填上
npm run db:install                # 按顺序执行 004 的三个脚本（建表 + 种子数据 + 视图）
npm start                         # 起服务，默认 http://127.0.0.1:3000
```

然后直接用浏览器打开 **http://127.0.0.1:3000/** —— 后端会同时托管前端页面，
所以前端和 API **同源**，不用管 CORS，HttpOnly 会话 Cookie 也直接生效。

生成一个 `SESSION_SECRET`：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> ⚠ 生产环境必须设置 `SESSION_SECRET`，否则服务会拒绝启动。
> 开发环境不配会用临时密钥，**每次重启都会让所有人掉线**。

### 连本机已有的 MySQL

```bash
docker exec -it mysql mysql -uroot -proot --default-character-set=utf8mb4 jz
```

### 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm start` | 起服务 |
| `npm run dev` | 起服务 + 文件变更自动重启 |
| `npm test` | 跑全部测试（47 项：单测 + 打真库的集成测试） |
| `npm run db:install` | 重跑 004 的三个脚本（幂等，可以随便跑） |

---

## 二、目录结构

```
backend/
├── package.json
├── .env.example              配置模板
├── scripts/
│   └── install-db.js         用 mysql2 执行 004 的三个脚本（免装 mysql 客户端）
├── src/
│   ├── server.js             入口：探活、启动、优雅关闭
│   ├── app.js                Express 应用装配（路由顺序在这里）
│   ├── config.js             环境变量 → 配置对象
│   ├── core/                 纯函数层，不碰 DB / 网络
│   │   ├── validate.js       入参校验
│   │   ├── password.js       盐、预哈希、bcrypt 封装
│   │   ├── recovery.js       恢复码生成与归一化
│   │   └── token.js          会话令牌签发 / 验签
│   ├── data/                 数据访问层
│   │   ├── users.js          users 表的读写
│   │   ├── preset-catalog.js 预设分类 / 支付方式目录
│   │   └── seed-user.js      新用户的默认数据播种
│   ├── db/
│   │   └── pool.js           mysql2 连接池
│   ├── middleware/
│   │   ├── session.js        会话解包、Cookie 读写
│   │   └── rate-limit.js     登录失败限流
│   └── routes/
│       └── auth.js           /api/auth/*
└── test/
    ├── helpers.js            起测试服务 + 带 Cookie 罐的 HTTP 客户端
    ├── core.test.js          纯函数单测
    ├── api.test.js           接口集成测试（打真数据库）
    └── preset-consistency.test.js  预设目录与数据库逐字段比对
```

### 分层约定

和前端的 `core / data / ui / pages` 分层是同一套思路：

```
routes/      HTTP 层：解析请求、调 data、拼响应
   ↓
data/        数据访问层：SQL
   ↓
core/        纯函数层：不碰 DB、不碰网络、不碰 DOM
```

`core/` 里的每个函数都能单独跑测试，不需要数据库。这和前端「口径只算一次」
是同一个思路：**能固化成纯函数的，就别散落在调用点**。

---

## 三、API 一览

所有接口都在 `/api/auth/` 下。**错误响应统一是 `{ error: '中文提示', code: '机器可读码' }`**，
前端直接把 `error` 显示出来即可。

| 方法 | 路径 | 需要登录 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | — | 注册，返回恢复码（**只返回这一次**） |
| POST | `/api/auth/login` | — | 登录，下发会话 Cookie |
| POST | `/api/auth/logout` | — | 登出，清 Cookie |
| GET | `/api/auth/me` | ✅ | 查当前登录用户 |
| POST | `/api/auth/reset-password` | — | 用恢复码重置密码 |
| POST | `/api/auth/change-password` | ✅ | 登录状态下改密码 |
| POST | `/api/auth/verify-password` | ✅ | 校验当前密码（敏感操作前的确认） |
| GET | `/api/health` | — | 探活 |

### 注册

```http
POST /api/auth/register
Content-Type: application/json

{"username":"mybook","password":"至少 8 位","confirm":"至少 8 位","remember":true}
```

`201`：

```json
{
  "user": {
    "id": "267c7458-0146-4b0e-940e-4cbec7e900e2",
    "username": "mybook",
    "lockEnabled": true,
    "lastLoginAt": null,
    "createdAt": 1798686983344
  },
  "recoveryCode": "HU3D-HXTN-76GB-5RAD"
}
```

注册会**同时种下**：16 个预设分类、5 个预设支付方式、1 行设置——
否则新账号进来是个空壳，前端连「餐饮」都没有。

| 状态码 | 含义 |
| --- | --- |
| `201` | 成功 |
| `400` | 参数不合法（`error` 是第一条错误原因） |
| `409` | 用户名已被注册（`code: USERNAME_TAKEN`） |

### 登录

```http
POST /api/auth/login
{"username":"mybook","password":"至少 8 位","remember":true}
```

`200` 返回 `{ "user": {...} }`。**用户不存在和密码错误返回完全相同的响应**
（401 / `INVALID_CREDENTIALS`），并且用户不存在时也会走一次 bcrypt，
避免用响应时间猜出哪些用户名存在。

连续失败会被限流：`429` / `RATE_LIMITED`。

### 找回密码

```http
POST /api/auth/reset-password
{"username":"mybook","recoveryCode":"HU3D-HXTN-76GB-5RAD","password":"新密码","confirm":"新密码"}
```

恢复码**大小写、空白、连字符都不敏感**。重置成功后旧密码和旧恢复码一起作废，
并返回一串**新的恢复码**（同样只展示一次）。

---

## 四、认证机制

### 会话令牌

令牌是无状态的 HMAC 签名串：

```
base64url(payload).base64url(HMAC-SHA256(payload, SESSION_SECRET))
payload = {"v":1,"uid":"<用户ID>","exp":<到期毫秒>,"rem":0|1}
```

验签用 `crypto.timingSafeEqual`（恒定时间比较）。改一个字节就验不过。

**代价要说清楚**：无状态意味着**服务端无法主动吊销**一个已签发的令牌。
用户点「登出」只能靠前端删 Cookie，「忘记密码」也无法让别处的会话立即失效。
要支持「登出所有设备」得加一张 `sessions` 表，把令牌里的 `uid` 换成 `sid`——
那是后面的事，本次没做。

### 三个 Cookie 各干什么

| Cookie | HttpOnly | 作用 |
| --- | --- | --- |
| `jz_session` | ✅ | **真正的凭证**。JS 读不到，XSS 也偷不走 |
| `jz_auth_state` | ❌ | 存在性提示：「有会话」。不含任何敏感信息 |
| `jz_backend` | ❌ | 模式标记：「这个页面是后端托管的」 |

`jz_auth_state` 存在的唯一理由是**让页面守卫不用等网络请求**：

页面守卫必须在 `<head>` 里**同步执行**（否则账本内容会先闪一下，见前端 `core/auth.js` 的注释）。
如果只有 HttpOnly 的会话 Cookie，JS 读不到，就没法同步判断「有没有登录」——
只能先把页面藏起来、等一次 `/api/auth/me` 回来再显示，每开一页都白闪一次。
加一个可读的存在性提示 Cookie，守卫就能同步判断：

- 没有 `jz_auth_state` → 确定没登录 → 同步跳转登录页
- 有 `jz_auth_state` → 先放行页面，后台核对；令牌真过期了再跳

### 有效期

| 场景 | 有效期 | Cookie 行为 |
| --- | --- | --- |
| 不勾「记住我」 | 12 小时（`SESSION_TTL_MS`） | 会话 Cookie，浏览器关了就没 |
| 勾「记住我」 | 30 天（`SESSION_REMEMBER_MS`） | 持久 Cookie，`maxAge` = 30 天 |

30 天与前端 `core/auth.js` 的 `REMEMBER_DAYS` 一致。

---

## 五、密码与恢复码

### 为什么不是「直接 bcrypt(password)」

**bcrypt 只看输入的前 72 字节，超出静默截断。** 这对中文密码是个实打实的 bug：

```js
const base   = '我'.repeat(24);          // 24 个汉字 = 72 字节
const longer = base + '加个蛋';           // 前 72 字节完全一样
bcrypt.compare(hash(base), hash(longer)); // → true！两个不同的密码互相认证成功
```

所以先把密码压成固定长度再交给 bcrypt：

```
preHash = sha256(salt + '|' + secret)   → 64 个十六进制字符 = 64 字节
hash    = bcrypt(preHash)                → 60 字符
```

64 字节 < 72 字节，不会被截断。`test/core.test.js` 里有这条的回归测试。

### 盐

`users.salt` 是每用户独立的 16 字节随机值（32 位十六进制，正好填满 `VARCHAR(32)`）。

它拼在预哈希的前面，有三个作用：同一密码在不同用户下哈希不同；
数据库里出现两行相同密码哈希时能立刻发现；保证密码和恢复码两条链路的输入域不同。

需要说明白：**salt 和 hash 在同一行，所以它不构成真正的安全边界**——
整表泄露时攻击者两者都拿得到。真正的安全边界是 bcrypt 本身的计算成本。

### 恢复码

16 位、4 组用连字符隔开，字母表去掉了 `0 / O / 1 / I / L` 等手抄容易认错的字符。
与前端 `core/auth.js` 的规则完全一致。

与前端唯一的差别：服务端用 `crypto.randomInt`（内部做拒绝采样，没有取模偏置），
前端的 `bytes[j] % 29` 是有偏的。

### 存储形态

| 列 | 内容 | 长度 |
| --- | --- | --- |
| `users.salt` | 随机盐（十六进制） | 32 |
| `users.password_hash` | bcrypt 串 | 60 |
| `users.recovery_hash` | bcrypt 串 | 60 |

两个哈希列都是 `VARCHAR(64)`，bcrypt 的 60 字符正好放得下——**不用改表结构**。

---

## 六、前端接入

### 两种模式自动判定

前端新增了 `assets/js/core/auth-gateway.js`，它在三处调用点之前加了一层分流：

```
1. localStorage['jz.api.base'] 有值   → 服务端模式，API 指向那个地址
2. Cookie 'jz_backend=1' 存在         → 服务端模式，API 同源
3. 否则                                → 本地模式，沿用 core/auth.js
```

**判定全部是同步的，不发网络请求。** 这很重要：页面守卫必须在 `<head>` 里同步执行，
如果要先「请求一下再判断」，每次打开页面都要多一次网络往返，守卫就没法同步决定跳不跳转。

于是：

- 后端托管页面（`http://127.0.0.1:3000/`）→ 自动走服务端账号
- 独立静态服务器（`python3 -m http.server 4173`）→ 自动走本机应用锁，行为和改造前一模一样

想手动指定后端地址（比如前端在 4173、后端在 3000）：

```js
localStorage.setItem('jz.api.base', 'http://127.0.0.1:3000');
```

跨源时后端需要放行这个来源——`.env` 里的 `CORS_ORIGINS` 默认已经包含
`http://127.0.0.1:4173` 和 `http://localhost:4173`。

### 前端改了哪些文件

| 文件 | 改动 |
| --- | --- |
| `assets/js/core/api.js` | **新增**：fetch 封装，统一返回 `{ ok, status, data, error, code }` |
| `assets/js/core/auth-server.js` | **新增**：服务端认证接口 |
| `assets/js/core/auth-gateway.js` | **新增**：模式判定 + 统一接口 + 页面守卫 |
| `assets/js/core/auth.js` | **原样未改**——本机应用锁照旧能用 |
| `pages/login.js` / `register.js` / `forgot-password.js` | 改走网关，文案按模式切换 |
| `pages/home.html` / `me.html` / `reports.html` / `budget.html` | 守卫调用从 `JZ.auth.requireUnlock` 换成 `JZ.authGateway.guard` |
| `assets/js/pages/me.js` | 「我的」页的登录保护区块改走网关 |
| `assets/js/ui/app-shell.js` | 侧边栏「锁定账本」改走网关 |

网关对上层暴露的接口和 `core/auth.js` 同名（`register` / `signIn` / `signOut` /
`resetPassword` / `changePassword` / `isUnlocked` / …），所以页面代码不用到处判断模式。

### 两处语义差异

**① 服务端模式不支持「关闭登录保护」。**
账号本身就要密码才能登录，再加一个开关只会让守卫的同步判断变复杂（守卫在 `<head>` 里同步执行，
拿不到 `lock_enabled`）。网关的 `enable()` / `disable()` 在服务端模式下明确返回错误，
「我的」页也会隐藏「关闭登录保护」按钮。

**② 服务端模式下用户名参与校验。**
本地应用锁按 PRD §6.8 的定位，用户名只用于展示、忘了也能进；服务端模式是真实账号，
用户名就是登录标识。

### ⚠ 明文密码经过网络

前端把**明文密码**提交给后端，由后端做 bcrypt。这是标准做法，但意味着：

- **生产环境必须上 HTTPS。** 本地开发走 `http://127.0.0.1:3000` 是明文传输的。
- `SESSION_COOKIE_SECURE=1` 只能在 HTTPS 页面下生效（浏览器限制）。

---

## 七、配置

全部通过环境变量，`.env.example` 是模板。Node 22 内置 `--env-file-if-exists=.env` 加载，
**不需要 dotenv 依赖**。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `NODE_ENV` | `development` | `production` 时缺 `SESSION_SECRET` 会拒绝启动 |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | 数据库地址 |
| `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `root` / `root` / `jz` | 数据库账号与库名 |
| `DB_POOL_SIZE` | `10` | 连接池大小 |
| `SESSION_SECRET` | 空 | **必填**。HMAC 签名密钥 |
| `SESSION_COOKIE_NAME` | `jz_session` | 会话 Cookie 名 |
| `SESSION_TTL_MS` | `43200000` | 未勾「记住我」的会话有效期（12 小时） |
| `SESSION_REMEMBER_MS` | `2592000000` | 勾「记住我」的有效期（30 天） |
| `SESSION_COOKIE_SECURE` | `0` | 生产走 HTTPS 时置 `1` |
| `BCRYPT_ROUNDS` | `10` | bcrypt 代价因子，10 ≈ 每次哈希 60~100ms |
| `CORS_ORIGINS` | `http://127.0.0.1:4173,http://localhost:4173` | 允许跨域的前端来源 |
| `RATE_LIMIT_WINDOW_MS` | `900000` | 限流窗口（15 分钟） |
| `RATE_LIMIT_MAX_FAILURES` | `5` | 窗口内失败多少次就限流 |
| `TRUST_PROXY` | — | 置 `1` 时信任 `X-Forwarded-For`（部署在反向代理后面才开） |

---

## 八、测试

```bash
npm test
```

**47 项，全部通过。** 用 Node 内置的 `node:test`，不需要任何测试框架依赖。

| 文件 | 覆盖 |
| --- | --- |
| `test/core.test.js` | 校验规则边界、恢复码格式与归一化、令牌签发/验签/过期/防篡改、盐与预哈希、**bcrypt 72 字节截断回归** |
| `test/api.test.js` | 真实 HTTP + 真实 MySQL：注册、登录、登出、`/me`、找回密码、改密码、限流、播种数据、**复合主键回归**、约束拦截 |
| `test/preset-consistency.test.js` | 预设分类 / 支付方式目录与数据库逐字段比对 |

集成测试起一个随机端口的真实 HTTP 服务（`app.listen(0)`），用自带的 Cookie 罐客户端打，
**跑完自动清理测试用户**，不会污染数据库。

### 预设目录为什么要单独测

预设分类 / 支付方式在仓库里有三份拷贝：后端 JS、004 的 seed SQL、前端 `mock.js`。
`test/preset-consistency.test.js` 把后端这份和数据库里的预设行逐字段比对——
把「重复定义」变成「有测试兜住的约定」，而不是靠人肉同步。

---

## 九、验证结果

| 检查 | 结果 |
| --- | --- |
| 后端单测 + 集成测试 | ✓ 47/47 通过 |
| 浏览器端到端（服务端模式，CDP 驱动 Chrome） | ✓ 14/14 通过 |
| 浏览器端到端（本地模式回归） | ✓ 10/10 通过 |
| 注册 → 登录 → 刷新保持会话 → 登出 | ✓ 全通 |
| 未登录访问主页 → 跳转登录页并带 `redirect` 参数 | ✓ |
| 已登录访问登录页 → 自动跳回首页 | ✓ |
| 密码错误提示 / 用户不存在提示 | ✓ 文案一致，不泄露账号是否存在 |
| 004 的三个脚本在主键改动后重跑 | ✓ 无错误无告警，62 项前端对拍仍全通过 |
| 登录失败限流 | ✓ 连续失败后返回 429 |

---

## 十、已知限制

| # | 限制 | 说明 |
| --- | --- | --- |
| 1 | **限流是进程内的** | 重启即清空，多实例部署时每个实例各算各的。生产要跨实例生效得换 Redis |
| 2 | **服务端无法吊销会话** | 无状态令牌的固有代价。「登出所有设备」需要加 `sessions` 表 |
| 3 | **账本数据仍在本机** | 本次只把认证上云。数据上云是另一个工程 |
| 4 | **明文密码经过网络** | 本地开发走 HTTP。生产必须 HTTPS |
| 5 | **没有 CSRF 令牌** | 依赖 `SameSite=Lax` Cookie 挡跨站请求。真要防 CSRF 得加 token |
| 6 | **没有安全响应头** | 没引 `helmet`。前端有大量内联 `<script>`，上 CSP 要先改造页面 |
| 7 | **没有 `users.lock_enabled` 的服务端开关** | 服务端模式不支持「关闭登录保护」，见「前端接入」 |
| 8 | **没有多因素认证** | PRD §4.1 提到生物识别，本期没做（WebAuthn） |

---

## 十一、常见问题

**Q：为什么 `users.salt` 要拼在密码前面？不是多此一举吗？**
bcrypt 自带盐，外层再拼一个确实不增加抗爆破能力。但它让 `users.salt` 这一列有实际用途
（不是摆设），也保证了密码和恢复码两条链路的输入域不同。真正扛爆破的是 bcrypt 本身。

**Q：为什么注册时返回恢复码？它安全吗？**
恢复码是 PRD §4.1 应用锁设计的延续——没有服务器就发不出短信验证码，恢复码是找回密码的唯一途径。
它只有一次展示机会，服务端只存 bcrypt 哈希，之后谁都拿不回原文（包括你自己）。
16 位去掉易混字符后约 78 bit 熵，比很多网站的「重置密码链接」短命得多，但仍然要当密码保管。

**Q：为什么 `categories` 的主键改成了 `(user_id, id)`？**
预设分类用固定 ID（`exp_food`），但每个用户都要有一份自己的预设分类。
主键只有 `id` 的话，第二个注册的用户插 `exp_food` 就会撞主键。
详见 `004.数据库脚本（数据库管理员DBA）/README.md` §6.8。

**Q：怎么清掉测试数据？**
集成测试会自动清理。手工建的用户：
```sql
DELETE FROM jz.categories      WHERE user_id = (SELECT id FROM jz.users WHERE username = 'xxx');
DELETE FROM jz.payment_methods WHERE user_id = (SELECT id FROM jz.users WHERE username = 'xxx');
DELETE FROM jz.user_settings   WHERE user_id = (SELECT id FROM jz.users WHERE username = 'xxx');
DELETE FROM jz.users           WHERE username = 'xxx';
```
（PRD §7.7 不建外键，所以要手动按顺序删。）

**Q：后端能同时给几个人用吗？**
能。所有业务表都带 `user_id`，查询必须带 `user_id` 条件——建议在数据访问层统一注入，
别在每个手写 SQL 里手写。`004` 的 8 个视图里的 JOIN 全都是 `(id, user_id)` 双条件，已经是多用户就绪的。

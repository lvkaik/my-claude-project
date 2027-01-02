# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 仓库构成

六个顶层目录，角色完全不同，**不要把它们当成同一套代码**：

| 目录 | 是什么 |
| --- | --- |
| `001.产品PRD（产品经理）/` | 需求规格，**唯一的规格来源**。`个人记账产品PRD-v1.0.md` |
| `002.产品UI原型（美术设计）/` | Stitch 生成的原始原型（9 个页面）。**已过期**，见下方「002 是历史快照」 |
| `003.前端代码（前端工程师）/frontend/` | **当前在维护的前端实现**。所有前端开发工作发生在这里 |
| `003.前端代码（前端工程师）/backend/` | **后端**（Express 5 + MySQL）。只做注册/登录/会话，账本数据仍留在前端本地，见「后端」 |
| `004.数据库脚本（数据库管理员DBA）/` | MySQL 表结构、种子数据、统计视图。**改表结构先看这里的 README** |
| `TMP.可删除/` | 一套**独立的、完整的** React + Vite + TS 实现（IndexedDB、PWA、87 个单测），视觉是另一套「纸张账本」风格。标记为可删除，**不要与 003 混用或互相引用** |

仓库是 git 仓库，默认分支 `main`。

### 002 是历史快照

`002.产品UI原型（美术设计）/UI/_4/code.html` ~ `_9/code.html` 与 `003/frontend/legacy/stitch-v1/4.html` ~ `9.html` **逐字节相同**。002 是设计侧的原始产出，003 是它的重构版。改 UI 只改 003，不要试图同步 002。

### legacy 不参与导航

`003/frontend/legacy/` 里的文件不被任何页面引用。其中 `login.html` / `register.html` / `forgot-password.html` 是早期版本，已被 `pages/` 下的登录保护三页取代（见下方「登录保护」）。整个目录可删，不要在新代码里链接它。

## 命令

`003/frontend/` **没有构建、没有测试、没有 lint、没有 `package.json`**。不要去找 `npm run build`。
（`003/backend/` 是另一套，有 `package.json` 和 `npm test`，见下方「后端」。）

```bash
cd "003.前端代码（前端工程师）/frontend"

# 本地服务（必须走 HTTP；file:// 下 Tailwind CDN 偶尔加载失败）
python3 -m http.server 4173 --bind 127.0.0.1
# → http://127.0.0.1:4173/

# 数据自检：分类合计必须等于月度合计
node -e '
global.window={};
["core/money","core/date","core/stats","core/routes","data/mock"]
  .forEach(f=>require("./assets/js/"+f+".js"));
const {money,stats,mock}=window.JZ;
for (const p of ["2026-10","2026-11","2026-12"]) {
  const tx=stats.inPeriod(mock.transactions,p), s=stats.summary(tx);
  const cat=money.sum(stats.byCategory(tx,mock.categoryMap,{type:"expense"}).entries,e=>e.amount);
  console.log(p, money.format(s.expense), cat===s.expense?"OK":"MISMATCH");
}'
```

改 `data/mock.js` 后**必须跑一次数据自检**——原型阶段没有测试替你兜底，分类合计和月度合计对不上是最容易犯的错。

### 验证改动的办法

没有测试框架，验证靠无头 Chrome 读渲染后的 DOM：

```bash
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless=new --disable-gpu --virtual-time-budget=8000 \
  --window-size=1440,1000 --dump-dom "http://127.0.0.1:4173/pages/home.html"
```

交互（抽屉、筛选、预算弹窗）无法用 `--dump-dom` 测，需要把页面塞进同源 iframe 里用脚本驱动，再 dump 外层页面的结果。窄屏截图不要直接用 `--window-size=390`，headless 窗口有最小宽度会截出假溢出——用 iframe 固定宽度再截。

## 架构

`003/frontend/` 是**无构建静态多页站点**。分层严格单向依赖：

```
pages/*.html          骨架 + 页面身份（<body data-page="home">）
   └─ assets/js/pages/*.js    页面逻辑：读 store → 调 core → 渲染
        ├─ assets/js/ui/*.js       界面基础设施（导航/浮层/抽屉/主题/下载）
        ├─ assets/js/data/*.js     store（会话内状态）→ mock（静态数据源）
        └─ assets/js/core/*.js     纯函数领域层（money/date/stats/routes），不碰 DOM
```

### 三条不可违反的约定

1. **令牌是唯一真源**。颜色、圆角、间距、字号只在 `assets/css/tokens.css` 定义；`tailwind-config.js` 和业务 CSS 只是消费它。深色模式靠切换 `<html data-theme="dark">` 整体换肤——**页面里不应出现任何 `dark:` 工具类**。
2. **导航只写一次**。`core/routes.js` 是路由表，侧边栏、底部 Tab、页面内跳转都从它生成；页面只声明 `data-page`。新增页面只改这一个文件。
3. **口径只算一次**。明细、报表、预算共用 `core/stats.js` 的同一套聚合。任何月度数字都现算，不写死——这正是重构前「首页说 3,286、报表说 3,482」要根治的问题。

### 为什么是经典脚本而不是 ES Modules

`file://` 下 Chrome 会用 CORS 策略拦掉 `<script type="module">`，双击打开就白屏。所以全部用经典脚本 + `window.JZ` 命名空间，**依赖顺序即 `<script>` 顺序**，改 HTML 时不能打乱顺序。新增模块要挂到 `JZ` 上（`(function (JZ) { ... })(window.JZ = window.JZ || {})`）。

### 金额

全链路整数「分」，展示才格式化（PRD §7 / FR-09.12）。`core/money.js` 是唯一入口：`decimalToCents` / `evaluate` / `sum` / `format` / `percent`。求值直接在字符串上做整数运算，`0.1+0.2` 得到 ¥0.30。**不要在任何地方用浮点数参与金额运算。**

### 日期

`date` 字段是本地日期字符串 `YYYY-MM-DD`，**禁止 `new Date("2026-12-30")`**（会被当成 UTC 跨时区偏移一天）。一律用 `core/date.js` 的 `parse` / `toDate` 按年月日分量构造。

`today` 固定为 `JZ.mock.today = '2026-12-30'`，静态 mock 不随真实日期漂移。所有日期函数都把 `today` 作为参数传入。

### 登录保护：本地应用锁 ↔ 服务端账号

有**两套**实现，由 `core/auth-gateway.js`（`JZ.authGateway`）分流。页面只跟网关打交道，
不要在页面代码里直接调 `JZ.auth.*` 或 `JZ.authServer.*`。

| 模式 | 判定条件（**全部同步，不发网络请求**） | 实现 | 账号在哪 |
| --- | --- | --- | --- |
| 服务端 | `localStorage['jz.api.base']` 有值，或 Cookie `jz_backend=1` | `core/auth-server.js` → 后端 `/api/auth/*` | MySQL `users` 表 |
| 本地 | 上面两条都不满足 | `core/auth.js`（原样保留，没动过） | `localStorage` 的 `jz.auth.*` |

判定必须同步：页面守卫在 `<head>` 里执行，若要先「请求一下再判断」，
每开一页都要多一次网络往返，守卫就没法同步决定跳不跳转，内容会白闪一次。

后端同时托管前端页面时（`http://127.0.0.1:3000/`）会种下 `jz_backend=1`，
前端用独立静态服务器跑（`python3 -m http.server 4173`）时没有这个 Cookie → 自动回落本地模式。

#### 本地模式（`core/auth.js`，`JZ.auth`）

`core/auth.js` 是本地模式下的唯一入口。三个页面 `pages/login.html`、`pages/register.html`、`pages/forgot-password.html`，页面逻辑在 `assets/js/pages/` 同名文件，三页共用的表单辅助在 `ui/auth-form.js`，样式在 `assets/css/pages/auth.css`。这三页在 `core/routes.js` 的 `AUTH_PAGES` 里标了 `nav: false`——**不进侧边栏和底部 Tab**，只有守卫跳转才会进来。

**它是访问锁，不是账号体系**：

- 没有服务器。「账号」退化为**本机用户名**，只用于展示，**不参与校验**——忘了用户名也进得去。
- 没有短信/邮件。「验证码」退化为注册时生成的**恢复码**（16 位、4 位一组、已去掉 0/O/1/I/L 等易混字符），由用户自己保存；重置密码后旧码作废并重新生成。
- 密码与恢复码只存**加盐哈希**，不存明文。

**存储**：`localStorage` 的 `jz.auth.*`（enabled / username / salt / passwordHash / recoveryHash / remember）跨会话保留；`sessionStorage` 的 `jz.auth.unlocked` 记录本次打开是否已解锁，**关掉标签页即失效**。「记住我」写 `jz.auth.remember`，有效期 30 天。

**两个必须知道的限制**：

- 哈希优先用 `crypto.subtle.digest('SHA-256')`；非安全上下文（部分浏览器的 `file://`）没有 `crypto.subtle`，会降级成双路 FNV-1a——**那不是密码学哈希**，只保证不存明文。用 `JZ.auth.isSecure()` 判断当前是否已降级。
- **它不加密数据**。账本仍以明文存在浏览器里，能开 DevTools 的人直接读得到，这把锁只挡「随手拿起来看」。真正的数据加密本期不做。

#### 服务端模式

后端用 **bcrypt** 哈希密码和恢复码。会话是**无状态 HMAC 签名令牌**，放在 HttpOnly Cookie `jz_session` 里。
另有一个可读 Cookie `jz_auth_state=1`，只是「有会话」的存在性提示——不是凭证，
它的唯一作用是让守卫能**同步**判断要不要跳转，不用等网络。

详见 `003.前端代码（前端工程师）/backend/README.md`。

#### 页面守卫

**本地模式**：`JZ.auth.requireUnlock('login.html')`
**服务端模式**：`JZ.authGateway.guard('login.html')`

两者都必须放在 `<head>` 里**同步执行**（home / reports / budget / me 四页都是这么写的）。
守卫会先把 `documentElement.style.visibility` 设为 `hidden` 再 `location.replace`
到 `login.html?redirect=…`，放晚了会先闪一下账本内容。

**分层例外**：`core/` 原本约定「纯函数、不碰 DOM」，`auth.js` 是第一个例外——它要读写
`localStorage` / `sessionStorage`，`requireUnlock` 还要改 `documentElement.style.visibility`
并 `location.replace`。`auth-gateway.js` 是第二个例外（还要读 Cookie）。
新增模块不要拿它们当先例。

**与 PRD 的差距**：FR-09.15 要求「进入应用**或超过 5 分钟无操作**后需验证」，§4.1 提到生物识别——两者当前都**未实现**，现在只在打开页面时验证一次。别把现状当成规格。

## 后端

`003.前端代码（前端工程师）/backend/` —— Express 5 + MySQL 8+，纯 JavaScript，**无构建、无 TypeScript**。

```bash
cd "003.前端代码（前端工程师）/backend"
npm install
cp .env.example .env          # 至少填 SESSION_SECRET
npm run db:install            # 执行 004 的三个脚本（幂等）
npm start                     # → http://127.0.0.1:3000/
npm test                      # 47 项：单测 + 打真库的集成测试
```

**它只做认证**：注册、登录、会话、找回密码。**账本数据没有上云**——前端仍然读
`data/mock.js` / `data/store.js`，一个字节都没上传。

分层和前端是同一套思路（`routes → data → core`，core 是纯函数），
详见 `backend/README.md` 与 `003.前端代码（前端工程师）/backend/src/`。

**注意与 PRD 的冲突**：PRD §5.3 明确把「云端账号体系 / 注册登录」列为不做项，
FR-09.11（P0）也要求「不发起任何包含用户数据的网络请求」。
当前实现把**身份认证**单独上云以最小化冲击，账本数据仍在本地——
但这是对 PRD 的一处**有意偏离**，改这块前先跟用户确认。

`004` 的表设计被后端依赖：`users.salt` / `users.password_hash` / `users.recovery_hash`
三列的长度是按 bcrypt 的 60 字符定的，`categories` / `payment_methods` 的复合主键
`(user_id, id)` 是多用户下每个用户各持一份预设分类的前提。**改表结构前先看
`004.数据库脚本（数据库管理员DBA）/README.md` 的 §6.8。**

## 容易踩的坑

- **`render()` 每次重新读取货币符号**。各页面模块顶部的 `SYMBOL` 会在 `render()` 开头被重新赋值——「我的」页切换货币符号后要跨页面生效。如果新增渲染入口绕过 `render()`，符号会停留在旧值。
- **深链参数会先重置会话筛选**。`home.html?date=…` 进页面时会 `resetFilters()` 再套用参数，否则会和 sessionStorage 里残留的筛选求交集得到空结果。同时会 `history.replaceState` 清掉 URL 参数，避免刷新时被重复当成深链。
- **浮层用 `history.pushState` 接管 Android 返回键**。`ui/overlay.js` 维护自己的栈；`dismissible: false` 的浮层（记一笔抽屉）要自己处理 Esc 与遮罩点击，否则会绕过「放弃这笔记录？」的脏检查。
- **账单与预算不持久化**。`data/store.js` 只在当前页面会话内改内存，刷新或跳转即丢。例外是货币符号与主题，写 `localStorage`（`jz.currencySymbol` / `jz.theme`）。
- **金额输入框的净化结果必须写回 `input.value`**，否则超限截断只在预览里生效、输入框看起来没反应（这是实测踩出来的）。
- **状态不能只靠颜色**（FR-09.18）。预算三档配色必须同时带文字（「进度正常」/「接近超支」/「已超支 ¥X」）。

## 已知限制（改之前先看 README）

`003/frontend/README.md` 的「已知限制」列了 6 条，其中三条需要设计决策而不是单纯实现：报表趋势图柱子宽 25px（低于 FR-09.17 的 44px 热区）、快捷标签高 36px、平板 768–1023px 侧边栏未做「可收起」。动这些之前先确认，别当成 bug 直接「修」。

## 与 PRD 的关系

代码注释里大量引用 `FR-xx.x` 编号（如 `FR-04.2`、`FR-05.4`），对应 `001/个人记账产品PRD-v1.0.md` §6 的功能需求。**改行为前先查 PRD 对应条目**，不要凭界面现状推断意图。

原型阶段曾按用户决策**不新增页面**——这条现在只对 PRD §5.3 里的 P9 分类管理、P10 支付方式管理、P11 导入恢复、P12 使用统计、P13 首次引导成立：它们在「我的」页统一标注为「后续版本」，不做死链。报表的分类下钻改用跳明细页按分类筛选实现。**例外是登录保护三页**（P14 登录 / P15 设置登录保护 / P16 找回密码），已新增且 `nav: false`，见「登录保护」。

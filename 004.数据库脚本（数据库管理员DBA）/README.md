# 简账 · 数据库设计（004）

个人记账产品的数据库结构、种子数据与统计口径视图。

**规格来源**：`001.产品PRD（产品经理）/个人记账产品PRD-v1.0.md` §7 数据模型
**实现对照**：`003.前端代码（前端工程师）/frontend/assets/js/`
**目标数据库**：MySQL 8.0+ / 8.4 LTS / 9.x / 26.x（本文在 MySQL 26.10.0 上实测通过）

---

## 一、目录结构与执行顺序

```
004.数据库脚本（数据库管理员DBA）/
├── README.md          本文档
├── 001_schema.sql     建表 DDL（8 张表）
├── 002_seed.sql       种子数据（预设分类 / 支付方式 / 演示账本）
└── 003_views.sql      统计口径视图（8 个）
```

三个脚本**按编号顺序执行**，且都可以重复执行（幂等）：

```bash
cd "004.数据库脚本（数据库管理员DBA）"

mysql -h 127.0.0.1 -P 3306 -uroot -p --default-character-set=utf8mb4 < 001_schema.sql
mysql -h 127.0.0.1 -P 3306 -uroot -p --default-character-set=utf8mb4 < 002_seed.sql
mysql -h 127.0.0.1 -P 3306 -uroot -p --default-character-set=utf8mb4 < 003_views.sql
```

> ⚠ 客户端务必带 `--default-character-set=utf8mb4`。不加的话中文会按 latin1
> 解释，脚本里的中文注释和 emoji 会变成乱码，甚至导致 SQL 语法错误。
> 脚本头部已有 `SET NAMES utf8mb4`，那管的是服务端，客户端这层要单独指定。

### 本地环境

本机已装好 MySQL 容器（`mysql:latest`，映射 `127.0.0.1:3306`，`root/root`）：

```bash
docker exec -it mysql mysql -uroot -proot --default-character-set=utf8mb4 jz
```

---

## 二、设计原则

全部来自 PRD，不是本设计自行发明的规则：

| 原则 | 出处 | 落地方式 |
| --- | --- | --- |
| 金额一律整数「分」，禁止浮点 | §7.1 / FR-09.12 | `amount_cents BIGINT`，`CHECK (BETWEEN 1 AND 9999999999)` |
| 主键用 UUID v4，禁止自增 | §7.1 | `CHAR(36)`；**唯一例外**是埋点表（见 §6.3） |
| 记账日期是本地日期、不带时区 | §7.1 | `trans_date DATE`——DATE 类型本身无时区 |
| 引用完整性由应用层保证，不建 FK | §7.7 | 全库**零外键约束**，逻辑外键用注释标注方向 |
| 维护 `schemaVersion` 支持迁移 | §7.6 | `user_settings.schema_version` |
| 口径只算一次 | CLAUDE.md 第三条约定 | 8 个视图固化 `core/stats.js` 的聚合逻辑 |
| 金额上限 99,999,999.99 元 | §6.1.3 | `CHECK` + 与 `core/money.js` 的 `MAX_CENTS` 对齐 |

### 三条不可违反的约定如何延续

CLAUDE.md 里的三条前端约定，在数据库层的对应物：

1. **令牌是唯一真源** → 分类色存 `color`（十六进制，PRD §7.2 规定的唯一真源），
   `token` 只是设计令牌键的索引；自定义分类 `token` 为 NULL，前端改用 `color` 内联。
2. **导航只写一次** → 对应物是「路由表只写一次」，数据库不涉及。
3. **口径只算一次** → `003_views.sql` 把 `core/stats.js` 的聚合搬进 SQL，
   服务端与前端算出的数字必须一致（已逐项对拍，见 §七）。

---

## 三、表清单

| 表 | 说明 | PRD 出处 |
| --- | --- | --- |
| `users` | 用户 + 应用锁凭证（盐、密码哈希、恢复码哈希） | §7 之外，源自 `core/auth.js` |
| `categories` | 分类，只停用不物理删除 | §7.2 |
| `payment_methods` | 支付方式，MVP 仅作标签 | §7.4 |
| `transactions` | 账单流水，全站最核心的表 | §7.1 |
| `budgets` | 预算，`category_id IS NULL` 表示月度总预算 | §7.3 |
| `user_settings` | 设置，每用户一行 | §7.5 |
| `backup_records` | 备份记录（导出流水） | §6.6 |
| `analytics_events` | 匿名埋点事件 | §9.3 |

### ER 关系

```
users ──┬──< user_settings      (1:1，每用户一行)
        │
        ├──< categories ──┬──< transactions >── payment_methods
        │       │         │        │
        │       │         └──< budgets
        │       │
        ├──< transactions
        ├──< payment_methods
        ├──< backup_records
        └──< analytics_events

关系说明（PRD §7.7）：
  Category     1 ──────< N Transaction     分类被引用，分类不可物理删除
  PaymentMethod 1 ─< N Transaction        支付方式被引用，同理不可物理删除
  Category     1 ──────< N Budget          每个分类每月最多一条预算
```

**全部关联是逻辑外键，数据库不建约束**（PRD §7.7 原文：「引用完整性由应用层保证，
不使用数据库级外键约束（便于后续迁移与同步）」）。`transactions.category_id` 等
字段在 DDL 注释里用 `逻辑外键 → xxx.id` 标注方向。

不建 FK 的代价是：**应用层必须自己保证不写孤儿引用**。数据库能挡住的是
「值不合法」（金额非正、备注超长、月份格式错、分类重名），挡不住的是
「引用了不存在的分类」。上线前建议在应用层加一道校验，或后续再评估加 FK。

⚠ **`categories` 与 `payment_methods` 的主键是 `(user_id, id)`，不是 `id`。**
预设分类用固定 ID（`exp_food`、`pm_wechat`），但每个用户都要有一份自己的，
所以主键必须带上 `user_id`。详见 §6.8。

---

## 四、字段映射：PRD / 前端 ↔ 数据库

PRD §7 用的是逻辑模型名，数据库里改了几个字段名。**改动原因全部是技术性的，
不是业务含义变化**：

| PRD / 前端 | 数据库 | 原因 |
| --- | --- | --- |
| `Transaction.id` | `transactions.id CHAR(36)` | UUID v4 |
| `Transaction.amount` | `transactions.amount_cents BIGINT` | 加 `_cents` 后缀明示单位是「分」，避免有人误当元 |
| `Transaction.date` | `transactions.trans_date DATE` | `date` 虽是 MySQL 非保留字，但易与 `DATE` 类型混淆；`trans_` 前缀表意更清楚 |
| `Transaction.createdAt` | `transactions.created_at BIGINT` | UTC 毫秒时间戳（PRD §7.1 明确是 integer） |
| `Category.order` | `categories.sort_order INT` | **`order` 是 MySQL 保留字** |
| `Category.color` | `categories.color CHAR(7)` | 十六进制色值，PRD §7.2 规定的字段 |
| （PRD 无） | `categories.token VARCHAR(32)` | 前端 `dom.catColor(token)` 拼 `rgb(var(--cat-<token>))`，需要这个键；`color` 是唯一真源，`token` 只是它的索引 |
| `Budget.amount` | `budgets.amount_cents BIGINT` | 同 Transaction |
| `Budget.categoryId` | `budgets.category_id VARCHAR(64)` | NULL 表示月度总预算 |
| `Settings.{10 个键}` | `user_settings` 的 10 个列 | 见下方说明 |
| `PaymentMethod.order` | `payment_methods.sort_order INT` | 同 `Category.order` |

### 关于 Settings 为什么不是键值表

PRD §7.5 把设置描述成「键 → 值」的字典。数据库里做成了**一行一列**，原因是
设置项是固定的 10 个键，且各自有类型和取值范围：

- `theme` 只能是 `light` / `dark` / `system` → `ENUM` 直接约束住
- `currencySymbol` 是符号字符串 → `VARCHAR(8)`
- `onboarded` / `anonymousStatsEnabled` 是布尔 → `BOOLEAN`

键值表（`settings(key, value)`）得靠应用层保证每个值的类型和取值域，写错了
也拦不住。一行一列还能让「读全部设置」变成一条 `SELECT *`，不用扫表。

### 用户表与本地应用锁的关系

`core/auth.js` 现在的实现把账号存在 `localStorage`：

| localStorage 键 | 对应列 |
| --- | --- |
| `jz.auth.username` | `users.username` |
| `jz.auth.salt` | `users.salt` |
| `jz.auth.passwordHash` | `users.password_hash` |
| `jz.auth.recoveryHash` | `users.recovery_hash` |
| `jz.auth.enabled` | `users.lock_enabled` |
| `jz.auth.remember` | `users.remember_until`（毫秒时间戳） |
| `jz.auth.unlocked`（sessionStorage） | 不入库——它是会话态，服务端用会话 token 承载 |

⚠ **一处不兼容**：`core/auth.js` 在非安全上下文（`file://` 打开页面）下没有
`crypto.subtle`，会降级成 16 位双路 FNV-1a；服务端一律用 64 位 SHA-256。
如果前端仍可能以 `file://` 运行，两边的哈希对不上，登录会失败。

---

## 五、视图清单：把 `core/stats.js` 的口径固化进 SQL

CLAUDE.md 第三条约定是「口径只算一次」。前端用 `core/stats.js` 的纯函数在内存里
聚合；这些视图是同一套口径的**服务端等价物**。

| 视图 | 对应的 stats.js 函数 | 用途 |
| --- | --- | --- |
| `v_monthly_summary` | `inPeriod()` + `summary()` | 月度支出/收入/结余/笔数 |
| `v_period_comparison` | `currentRange()` + `prevSameRange()` + `compareWithPrev()` | 环比（本月至今 vs 上月同期） |
| `v_daily_average` | `dailyAverage()` | 日均支出（FR-05.2） |
| `v_category_monthly` | `byCategory()` 的聚合部分 | 分类月度聚合 |
| `v_category_share` | `byCategory()` 的 percent | 分类占比 |
| `v_daily_trend` | `dailySeries()` | 每日趋势，**未记账日期零填充**（FR-05.13） |
| `v_budget_progress` | `budgetProgress()` + `budgetState()` + `categoryBudgets()` | 预算进度与三档状态 |
| `v_category_summary` | —— | 单分类跨月汇总（报表下钻，PRD §5.3 P5） |

### 口径上的三个刻意选择

**① 百分比一律保留 1 位小数**，与 `core/money.js` 的 `percent()` 一致：

```js
function percent(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;   // 1 位小数
}
```

SQL 侧对应 `ROUND(x * 100 / y, 1)`，不是 2 位。

**② 预算三档状态先四舍五入再判定**。前端 `budgetState(percent)` 收到的
`percent` 来自 `money.percent()`，已经四舍五入到 1 位小数了。所以 SQL 里必须
**先 `ROUND(...,1)` 再比较 80 / 100**，否则 79.96% 会被判成 `warning`，
和前端对不上。`v_budget_progress` 里就是这么写的。

**③ 合并小项没有固化进视图**。前端 `byCategory({mergeSmall:true})` 在分类数 > 8
时会把占比 < 2% 的合并成「其他」（FR-05.10）。那是纯展示层的收窄，且合并口径
依赖当期分类数量，放进视图反而丢信息。需要时在查询侧再包一层。

### 视图里的「今天」从哪来

`v_period_comparison` 和 `v_daily_average` 用 `CURDATE()` 判定「本月至今」和
「上月同期」的截止日。**`CURDATE()` 依赖 MySQL 会话时区**：

```sql
SET time_zone = '+08:00';   -- 与用户本地时区一致
```

不设的话，跨时区部署会让「本月至今」和「上月同期」的截止日算错。
另外前端 mock 把 `today` 固定为 `2026-12-30`，而服务器当天是 `2026-12-31`，
所以 2026-12 的「日均支出」两边会差一天（前端 30 天口径 ¥207.00，
SQL 31 天口径 ¥200.32）。这是**预期的**——生产环境由应用把自己的「今天」传进来。

---

## 六、关键设计决策与取舍

### 6.1 金额：整数分 + 上下界双重约束

```sql
`amount_cents` BIGINT NOT NULL,
CONSTRAINT `ck_tx_amount_range` CHECK (`amount_cents` BETWEEN 1 AND 9999999999)
```

上界 `9999999999` 分 = 99,999,999.99 元，直接取自 `core/money.js` 的 `MAX_CENTS`
（PRD §6.1.3）。前端 `money.evaluate()` 会拦超限输入，数据库这边再兜一道底。

用 `BIGINT` 而不是 `INT`：`INT` 上限 2,147,483,647 分 = 2147 万元，
单笔够用，但**求和**（比如年度合计）容易溢出。`BIGINT` 上限 922 亿亿元，够用。

### 6.2 预算唯一约束：MySQL 的 NULL 陷阱

PRD §7.3 要求 `(period, categoryId)` 组合唯一。**直接照写是错的**：

```sql
-- ❌ 无效！MySQL 唯一索引不约束 NULL，
--    同一个 period 能插出任意多条「总预算」（category_id IS NULL）
UNIQUE KEY (`user_id`, `period`, `category_id`)
```

正确做法是加一个 STORED 生成列，把 NULL 归一化成空串：

```sql
`category_key` VARCHAR(64) GENERATED ALWAYS AS (COALESCE(`category_id`, '')) STORED,
UNIQUE KEY `uk_budgets_period_category` (`user_id`, `period`, `category_key`)
```

已实测：第二条同 period 的总预算被拒（`ERROR 1062`）。

生成列不额外占存储，读写都由引擎维护。代价是 `SELECT *` 会多一列
（值恒等于 `category_id` 或 `''`），以及它不能被直接 INSERT/UPDATE。

### 6.3 埋点表为什么是全文唯一的自增主键

PRD §7.1 说「禁止使用自增 ID（为第二版云同步预留）」。`analytics_events` 破例：

- 事件只追加、量大、不需要跨设备同步，UUID 会浪费索引空间
- 事件表本来就不出本地、不参与备份恢复

其余 7 张表**全部**用 UUID v4，符合 PRD 的云同步预留。

### 6.4 埋点表刻意不含任何金额、备注、分类名、日期

PRD §9.3 的「不上报的字段」列表是硬约束。所以 `analytics_events` 的列只有
事件名、耗时、点击次数、布尔标记、平台、版本、错误码——**没有** `amount_cents`、
没有 `note`、没有 `category_name`、没有 `trans_date`。

已实测：往该表写 `amount_cents` 列直接报 `Unknown column`。
这条约束是靠「表里根本没有这一列」保证的，比靠应用层自觉可靠。

`backup_records` 里存了精确的 `transaction_count`，那不违反 §9.3——
§9.3 约束的是**匿名上报事件**，备份记录是本地流水，本来就在用户自己机器上。

### 6.5 分类色存两列而不是一列

PRD §7.2 只定义了 `color`（十六进制），但前端 `mock.js` 和 `dom.catColor()`
用的是 `token`（设计令牌键），且**前端从来没读过 `color` 字段**。
两个都存：

- `color CHAR(7)` — 唯一真源，PRD 规定，自定义分类由用户选（FR-03.1）
- `token VARCHAR(32)` — 预设分类指向 `tokens.css` 的 `--cat-<token>`，
  自定义分类为 NULL

前端改造时：预设分类继续用 `token` 走 CSS 变量；自定义分类 `token` 为空，
回退到 `color` 内联样式。**不要**反过来用 `token` 当真源——用户能在设置里
挑任意颜色，`token` 表达不了。

### 6.6 一个已知的取舍：密码哈希与恢复码共用盐

`core/auth.js` 现在用同一个 `salt` 算 `password_hash` 和 `recovery_hash`。
数据库照搬了这个设计（`users` 只有一列 `salt`）。

安全上更好的做法是两者各用各的盐——恢复码只有 16 位（去掉易混字符后
约 78 bit 熵），共用盐会让两者的哈希互相提供验证辅助信息。

没分开的原因是**保持与前端实现一致**，迁移时不用改前端哈希逻辑。
若要把密码迁移到服务端（而不是让前端把哈希传上来），建议顺手拆成两列：
`password_salt` + `recovery_salt`。

### 6.7 一个已知的取舍：`users.username` 唯一

PRD 的定位是「本机用户名，只用于展示，不参与校验」，§6.8 明确「我们不需要
注册账号」。但放进服务端数据库后，用户名成了登录标识，唯一约束是自然的。

如果将来真做成多用户，且允许重名，删掉 `uk_users_username` 即可，
不影响其他表。

### 6.8 分类与支付方式的主键：为什么是 `(user_id, id)`

预设分类用的是**固定 ID**（`exp_food`、`pm_shopping`、`pm_wechat`……），
前端 `data/mock.js` 也按这套 ID 写死了。但每个用户都要有**自己的一份**预设分类。

主键只有 `id` 的时候，第二个注册的用户插 `exp_food` 就会撞主键：

```
ERROR 1062 Duplicate entry 'exp_food' for key 'categories.PRIMARY'
```

改成复合主键后，`exp_food` 在每个用户下各存一份，互不干扰：

```sql
PRIMARY KEY (`user_id`, `id`)
```

**为什么只有这两张表要改**：其余 6 张表的主键本来就是 UUID（`transactions.id`
是 `CHAR(36)` 随机生成，天然全局唯一），而 `categories.id` / `payment_methods.id`
对预设来说是个**语义 ID**（表达「这是餐饮分类」而不是「这是哪一条记录」），
所以要用 `(user_id, 语义ID)` 才能既表达语义又允许每个用户各持一份。

**引用时必须同时带 `user_id`**。这与 PRD §7.7「不建外键、引用完整性由应用层保证」
是一致的——`003_views.sql` 里的 JOIN 本来就全是 `(id, user_id)` 双条件：

```sql
LEFT JOIN `categories` c
  ON c.`id`      = t.`category_id`
 AND c.`user_id` = t.`user_id`
```

`uk_categories_name (user_id, type, name)` 与 `uk_payment_methods_name (user_id, name)`
本来就是按用户隔离的，不用动。

#### 迁移怎么做的

`CREATE TABLE IF NOT EXISTS` **不会修改已存在的表**，所以 `001_schema.sql` 末尾
加了一段幂等迁移：查 `information_schema.STATISTICS` 看主键是不是还是 `id`，
是的话就 `ALTER TABLE ... DROP PRIMARY KEY, ADD PRIMARY KEY (user_id, id)`。

```sql
SET @pk := (
  SELECT GROUP_CONCAT(`COLUMN_NAME` ORDER BY `SEQ_IN_INDEX` SEPARATOR ',')
    FROM `information_schema`.`STATISTICS`
   WHERE `TABLE_SCHEMA` = DATABASE()
     AND `TABLE_NAME`   = 'categories'
     AND `INDEX_NAME`   = 'PRIMARY'
);
SET @sql := IF(@pk = 'id',
  'ALTER TABLE `categories` DROP PRIMARY KEY, ADD PRIMARY KEY (`user_id`, `id`)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
```

- 全新建库时主键本来就是复合的 → 这段是空转
- 老库上跑一次 → 自动升级
- 重复执行 → 已经是复合主键，还是空转

> 用 `information_schema.STATISTICS` 而不是 `KEY_COLUMN_USAGE`：前者的
> `SEQ_IN_INDEX` 才是列在索引里的顺序，`KEY_COLUMN_USAGE` 里没有这个列。

---

## 七、验证结果

脚本已在 **MySQL 26.10.0**（Docker 容器 `mysql`）上实测通过。

### 7.1 脚本执行

| 检查 | 结果 |
| --- | --- |
| 三个脚本从空库顺序执行 | ✓ 无错误、无告警 |
| 三个脚本重复执行（幂等） | ✓ 无错误 |
| 主键迁移（`categories` / `payment_methods` → `(user_id, id)`） | ✓ 自动执行，重复跑是空转 |
| 两个用户各持一份 `exp_food` | ✓ 不再撞主键（后端集成测试有回归用例） |
| `only_full_group_by` 兼容性 | ✓ 已处理（见下） |
| MySQL 8.0+ 弃用告警 | ✓ 已清零（`TINYINT(1)` → `BOOLEAN`，`VALUES()` → 行别名） |

### 7.2 视图与前端 `core/stats.js` 逐项对拍

用 node 直接跑前端真实的 `core/stats.js`，和 SQL 视图的输出逐个数字比对，
**62 项全部通过**：

| 口径 | 样本 | 前端 | SQL |
| --- | --- | --- | --- |
| 月度汇总 | 2026-10/11/12 支出·收入·结余·笔数 | ¥6,100 / ¥12,000 / ¥5,900 / 18 | 一致 |
| 分类占比 | 2026-12 支出 7 个分类的金额与占比 | 居住 38.6%、购物 23.2%… | 一致 |
| 预算进度 | 已花 / 百分比 / 三档状态（含 78.8% 与 103% 边界样本） | — | 一致 |
| 每日趋势 | 天数 31、零填充、总金额、有记账天数 18 | — | 一致 |
| 环比 | 本期 / 上月同期 / 环比%（含上月为 0 → NULL） | 7.8 / -5.6 / null | 一致 |
| 日均支出 | 2026-11 / 2026-10 | ¥192.00 / ¥196.77 | 一致 |

对照基准来自 `mock.js` 头部注释给出的口径：

```
2026-12  支出 ¥6,210.00 / 收入 ¥12,800.00 / 结余 ¥6,590.00
2026-11  支出 ¥5,760.00 / 收入 ¥12,000.00
2026-10  支出 ¥6,100.00 / 收入 ¥12,000.00
```

同时满足 CLAUDE.md 要求的自检：**分类合计 = 月度合计**（收入、支出均已核对）。

### 7.3 约束确实拦得住脏数据

11 条非法写入全部被拒：

| # | 非法写入 | 结果 |
| --- | --- | --- |
| ① | 同 period 第二条总预算（`category_id IS NULL`） | ✗ `1062` 唯一索引 |
| ② | 同 period + 同分类重复预算 | ✗ `1062` 唯一索引 |
| ③ | 金额 = 0 | ✗ `3819` CHECK |
| ④ | 金额为负 | ✗ `3819` CHECK |
| ⑤ | 金额超 `MAX_CENTS` | ✗ `3819` CHECK |
| ⑥ | 备注 101 字符 | ✗ `1406` 列长度 |
| ⑦ | 分类名 9 字符 | ✗ `1406` 列长度 |
| ⑧ | 同类型下分类重名 | ✗ `1062` 唯一索引（FR-03.2） |
| ⑨ | 非法月份 `2026-13` | ✗ `3819` CHECK |
| ⑩ | 非法色值 `red` | ✗ `3819` CHECK |
| ⑪ | 往埋点表写金额列 | ✗ `1054` 列不存在（§9.3 硬约束） |

### 7.4 踩过的坑：`only_full_group_by`

MySQL 8.0+ 默认开启 `ONLY_FULL_GROUP_BY`，分组查询的 SELECT 列表里不能出现
非聚合的分组外列。最初的 `v_monthly_summary` 和 `v_daily_average` 都在
GROUP BY 外引用了 `trans_date`，直接报 `ERROR 1055`。

改法是取 `MIN(trans_date)`——同一分组内所有行的月份本来就相同：

```sql
DAY(LAST_DAY(MIN(t.`trans_date`))) AS `days_in_month`
```

---

## 八、与 PRD 的差距

以下几条 PRD 提到、但当前数据库设计**没有**覆盖：

| PRD 条目 | 现状 | 说明 |
| --- | --- | --- |
| §7.6「迁移前自动在本地保留一份上一版本数据的备份副本」 | 只有 `user_settings.schema_version` | 没有单独的迁移历史表（`schema_migrations`）。当前 DDL 走 `CREATE TABLE IF NOT EXISTS`，改动靠人工 |
| §6.7 P9/P10 分类与支付方式管理 | 表结构已支持 | 但「拖拽排序」只存 `sort_order`，不存完整顺序，批量重排要事务里逐条更新 |
| §9.2 方案一「本地使用统计面板」 | 视图可算 | 连续记账天数、累计记账天数这类需要「今天」作参数的指标，用 `transactions` 现算即可，没做视图 |
| FR-09.15「超过 5 分钟无操作后需验证」 | 未实现 | 前端现状就是打开时验证一次 |
| §12/Q2 自定义月起始日 | 未支持 | `period` 固定自然月 `YYYY-MM` |

---

## 九、常用查询

### 首页月度概览

```sql
SELECT period,
       expense_cents / 100 AS 支出元,
       income_cents  / 100 AS 收入元,
       balance_cents / 100 AS 结余元
FROM   v_monthly_summary
WHERE  user_id = ? AND period = '2026-12';
```

### 某月账单明细（按日分组，带当日合计）

```sql
SELECT t.`trans_date`,
       t.`id`, t.`type`, t.`amount_cents`, t.`note`,
       c.`name` AS 分类, c.`icon` AS 图标,
       pm.`name` AS 支付方式,
       SUM(CASE WHEN t.`type`='expense' THEN t.`amount_cents` ELSE 0 END)
         OVER (PARTITION BY t.`trans_date`) AS 当日支出分,
       SUM(CASE WHEN t.`type`='income'  THEN t.`amount_cents` ELSE 0 END)
         OVER (PARTITION BY t.`trans_date`) AS 当日收入分
FROM   `transactions` t
LEFT JOIN `categories`      c  ON c.`id`      = t.`category_id`       AND c.`user_id` = t.`user_id`
LEFT JOIN `payment_methods` pm ON pm.`id`     = t.`payment_method_id` AND pm.`user_id`= t.`user_id`
WHERE  t.`user_id` = ? AND t.`trans_date` BETWEEN '2026-12-01' AND '2026-12-31'
ORDER  BY t.`trans_date` DESC, t.`created_at` DESC;
```

### 分类占比（报表页）

```sql
SELECT category_name, category_icon, amount_cents, percent
FROM   v_category_share
WHERE  user_id = ? AND period = '2026-12' AND type = 'expense'
ORDER  BY percent DESC;
```

### 预算卡片（含三档状态文案，FR-09.18 要求状态不能只靠颜色）

```sql
SELECT IFNULL(category_name, '月度总预算') AS 预算项,
       budget_cents, spent_cents, percent, budget_state,
       CASE budget_state
         WHEN 'over'    THEN CONCAT('已超支 ¥', FORMAT((spent_cents - budget_cents) / 100, 2))
         WHEN 'warning' THEN '接近超支'
         ELSE '进度正常'
       END AS 状态文案
FROM   v_budget_progress
WHERE  user_id = ? AND period = '2026-12';
```

### 备份提醒（FR-06.16：距上次备份超过 30 天）

```sql
SELECT `last_backup_at` FROM `user_settings` WHERE `user_id` = ?
-- last_backup_at IS NULL
--   OR last_backup_at < (UNIX_TIMESTAMP(CURRENT_TIMESTAMP - INTERVAL 30 DAY) * 1000)
```

### 连续记账天数 / 累计记账天数（PRD §9.2）

```sql
-- 累计记账天数（对应 stats.activeDays）
SELECT COUNT(DISTINCT `trans_date`) AS 累计记账天数
FROM   `transactions` WHERE `user_id` = ?;

-- 当前连续记账天数（对应 stats.streak：从「今天」往回数，断一天即止）
-- 用递归 CTE 逐日回溯；今天没有记账时结果是 0，与前端行为一致。
WITH RECURSIVE `days` AS (
  SELECT DISTINCT `trans_date` FROM `transactions` WHERE `user_id` = ?
),
`streak` AS (
  SELECT CURDATE() AS d, 1 AS n
  FROM `days` WHERE `trans_date` = CURDATE()
  UNION ALL
  SELECT DATE_SUB(s.d, INTERVAL 1 DAY), s.n + 1
  FROM `streak` s
  JOIN `days` ON `days`.`trans_date` = DATE_SUB(s.d, INTERVAL 1 DAY)
)
SELECT COALESCE(MAX(n), 0) AS 当前连续天数 FROM `streak`;
```

> `CURDATE()` 同样依赖会话时区；生产环境请把「今天」作为参数传进来，
> 做法是把 `CURDATE()` 换成 `?`（占位符）并绑定应用的本地日期。

---

## 十、备份与迁移

### 结构备份

```bash
docker exec mysql mysqldump -uroot -proot --default-character-set=utf8mb4 \
  --single-transaction --routines --triggers jz > jz_$(date +%Y%m%d_%H%M).sql
```

`--single-transaction` 让 InnoDB 的一致性快照不锁表。

### 逻辑备份格式对齐 PRD FR-06.1

PRD 要求导出 JSON 备份，含「全部账单、分类、支付方式、预算、设置，
以及导出时间与数据版本号」。数据库侧的对应导出：

```sql
SELECT JSON_OBJECT(
  'schemaVersion', (SELECT `schema_version` FROM `user_settings` WHERE `user_id` = ?),
  'exportedAt',    UNIX_TIMESTAMP(CURRENT_TIMESTAMP) * 1000,
  'transactions',  (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                      'id', `id`, 'type', `type`, 'amount', `amount_cents`,
                      'categoryId', `category_id`, 'date', `trans_date`,
                      'paymentMethodId', `payment_method_id`, 'note', `note`,
                      'createdAt', `created_at`, 'updatedAt', `updated_at`))
                    FROM `transactions` WHERE `user_id` = ?),
  'categories',    (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                      'id', `id`, 'name', `name`, 'type', `type`, 'icon', `icon`,
                      'color', `color`, 'order', `sort_order`, 'archived', `archived`,
                      'isPreset', `is_preset`, 'isFallback', `is_fallback`))
                    FROM `categories` WHERE `user_id` = ?),
  'paymentMethods',(SELECT JSON_ARRAYAGG(JSON_OBJECT(
                      'id', `id`, 'name', `name`, 'icon', `icon`,
                      'order', `sort_order`, 'archived', `archived`))
                    FROM `payment_methods` WHERE `user_id` = ?),
  'budgets',       (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                      'id', `id`, 'period', `period`, 'categoryId', `category_id`,
                      'amount', `amount_cents`, 'createdAt', `created_at`,
                      'updatedAt', `updated_at`))
                    FROM `budgets` WHERE `user_id` = ?),
  'settings',      (SELECT JSON_OBJECT(
                      'currencySymbol', `currency_symbol`, 'theme', `theme`,
                      'lastBackupAt', `last_backup_at`, 'onboarded', `onboarded`,
                      'lastUsedCategoryId', `last_used_category_id`,
                      'lastUsedIncomeCategoryId', `last_used_income_category_id`,
                      'lastUsedPaymentMethodId', `last_used_payment_method_id`,
                      'budgetAlertShownPeriod', `budget_alert_shown_period`,
                      'anonymousStatsEnabled', `anonymous_stats_enabled`)
                    FROM `user_settings` WHERE `user_id` = ?)
) AS backup;
```

> 注意 JSON 备份里 `amount` 用的是**整数分**（PRD §7.1）。
> 只有 FR-06.2 的 **CSV** 导出才转成「元」并保留 2 位小数。

### 结构变更的规矩

- 加字段：直接 `ALTER TABLE ... ADD COLUMN`，新列给 DEFAULT 或 NULL
- 改字段名：先加新列 → 双写 → 回填 → 切读 → 删旧列。**不要**直接 `CHANGE COLUMN`
  ——前端还在用旧名，改名会让正在跑的页面直接报错
- 任何结构变更都要同步更新 `user_settings.schema_version`（PRD §7.6）
- 迁移前先跑一次结构备份

---

## 十一、常见问题

**Q：为什么金额存 `BIGINT` 不用 `DECIMAL`？**
PRD §7.1 和 FR-09.12 要求整数分。整数运算没有浮点误差，`0.1 + 0.2` 在分制下
就是精确的 30 分。`DECIMAL` 虽然也精确，但每次求和都要走定点数库，
比整数慢，而且引入「元/分」换算的中间态——正是 PRD 要根除的那类问题。

**Q：为什么不建外键？**
PRD §7.7 明确要求，理由是「便于后续迁移与同步」。建了 FK 之后，
批量导入、跨设备合并、删用户时都要额外处理约束顺序。
代价是引用完整性得靠应用层保证，见 §三。

**Q：`user_settings` 是「每用户一行」，那多用户怎么隔离？**
所有业务表都带 `user_id`，查询时必须带 `user_id` 条件。
这是应用层的责任——建议在数据访问层统一注入这个条件，别在每个手写 SQL 里手写。

**Q：能不能直接改 `CREATE DATABASE` 里的库名？**
可以。三个脚本里的 `jz` 都是字面量，改的时候一起改。
但 `002_seed.sql` 里的 `@demo_user_id` 也要跟着改成自己的 UUID。

**Q：`analytics_events` 真的没有金额列吗？**
真的。这是 PRD §9.3「不上报的字段」列表的硬约束，靠「表里没这一列」保证，
而不是靠应用层自觉。已实测：往该表写 `amount_cents` 会报 `Unknown column`。

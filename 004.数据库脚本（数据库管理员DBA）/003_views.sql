-- ==========================================================================
-- 简账 · 统计口径视图
-- --------------------------------------------------------------------------
-- 依赖：001_schema.sql、002_seed.sql（演示数据）
--
-- 为什么要视图：CLAUDE.md 的第三条约定是「口径只算一次」——明细、报表、预算
-- 共用 core/stats.js 的同一套聚合，避免出现「首页说 3,286、报表说 3,482」
-- 这种页面间数据打架。PRD §8 对应要求是 FR-05.x。
--
-- 前端把 stats.js 作为纯函数在内存里跑；这些视图是同一套口径的**服务端等价物**，
-- 两边必须能对出同样的数字。每条视图都标注了对应的 stats.js 函数。
--
-- ⚠ CURDATE() 依赖 MySQL 会话时区。跨时区部署时请先
--     SET time_zone = '+08:00';   -- 与用户本地时区一致
--   否则「本月至今」「上月同期」的截止日会错。
--
-- ⚠ 百分比一律保留 1 位小数，与 core/money.js 的 percent() 一致：
--     Math.round((part / total) * 1000) / 10
-- ==========================================================================

SET NAMES utf8mb4;
USE `jz`;


-- ==========================================================================
-- v_monthly_summary —— 月度汇总
-- --------------------------------------------------------------------------
-- 对应 core/stats.js：inPeriod() + summary()
--   支出 / 收入 / 结余 / 各类笔数，口径是**整月**（不含「本月至今」截断）。
--
-- 结余 = 收入 − 支出，对应 stats.summary() 的 balance。
-- ==========================================================================
CREATE OR REPLACE VIEW `v_monthly_summary` AS
SELECT
  t.`user_id`                                   AS `user_id`,
  DATE_FORMAT(t.`trans_date`, '%Y-%m')          AS `period`,
  SUM(CASE WHEN t.`type` = 'expense' THEN t.`amount_cents` ELSE 0 END) AS `expense_cents`,
  SUM(CASE WHEN t.`type` = 'income'  THEN t.`amount_cents` ELSE 0 END) AS `income_cents`,
  SUM(CASE WHEN t.`type` = 'income' THEN t.`amount_cents` ELSE -t.`amount_cents` END) AS `balance_cents`,
  SUM(t.`type` = 'expense')                     AS `expense_count`,
  SUM(t.`type` = 'income')                      AS `income_count`,
  COUNT(*)                                      AS `txn_count`,
  -- 同组内所有行的月份相同，取 MIN() 让 days_in_month 落在 GROUP BY 之外也合法
  DAY(LAST_DAY(MIN(t.`trans_date`)))             AS `days_in_month`
FROM `transactions` t
GROUP BY t.`user_id`, DATE_FORMAT(t.`trans_date`, '%Y-%m');


-- ==========================================================================
-- v_period_comparison —— 环比（本月至今 vs 上月同期）
-- --------------------------------------------------------------------------
-- 对应 core/stats.js：currentRange() + prevSameRange() + compareWithPrev()
--
-- 口径严格照抄前端：
--   · 当前月未结束 → 只算到今天（本月至今）；已结束的月 → 整月
--   · 上月同期 → 上个月同一天为止；上月天数不足则收口到上月末
--     （例：3 月 31 日对比 2 月，上月同期截止 2 月 28 日）
--   · 上月同期为 0 → 环比百分比返回 NULL，界面显示「—」而不是 ∞
--     （前端 compareWithPrev 的 delta() 就是这个行为）
-- ==========================================================================
CREATE OR REPLACE VIEW `v_period_comparison` AS
WITH `months` AS (
  SELECT DISTINCT `user_id`, DATE_FORMAT(`trans_date`, '%Y-%m') AS `period`
  FROM `transactions`
),
`span` AS (
  SELECT
    m.`user_id`,
    m.`period`,
    DATE(CONCAT(m.`period`, '-01')) AS `cur_start`,
    LAST_DAY(DATE(CONCAT(m.`period`, '-01'))) AS `cur_end`,
    DATE_FORMAT(DATE_SUB(DATE(CONCAT(m.`period`, '-01')), INTERVAL 1 MONTH), '%Y-%m') AS `prev_period`
  FROM `months` m
),
`cur` AS (
  SELECT
    s.`user_id`, s.`period`,
    COALESCE(SUM(CASE WHEN t.`type` = 'expense' THEN t.`amount_cents` ELSE 0 END), 0) AS `expense_cents`,
    COALESCE(SUM(CASE WHEN t.`type` = 'income'  THEN t.`amount_cents` ELSE 0 END), 0) AS `income_cents`
  FROM `span` s
  LEFT JOIN `transactions` t
    ON t.`user_id`    = s.`user_id`
   AND t.`trans_date` BETWEEN s.`cur_start` AND LEAST(s.`cur_end`, CURDATE())
  GROUP BY s.`user_id`, s.`period`
),
`prev` AS (
  SELECT
    s.`user_id`, s.`period`,
    COALESCE(SUM(CASE WHEN t.`type` = 'expense' THEN t.`amount_cents` ELSE 0 END), 0) AS `expense_cents`,
    COALESCE(SUM(CASE WHEN t.`type` = 'income'  THEN t.`amount_cents` ELSE 0 END), 0) AS `income_cents`
  FROM `span` s
  LEFT JOIN `transactions` t
    ON t.`user_id`    = s.`user_id`
   AND t.`trans_date` BETWEEN DATE(CONCAT(s.`prev_period`, '-01'))
                          AND CASE
                                WHEN CURDATE() > s.`cur_end`
                                  THEN LAST_DAY(DATE(CONCAT(s.`prev_period`, '-01')))
                                ELSE LEAST(
                                       LAST_DAY(DATE(CONCAT(s.`prev_period`, '-01'))),
                                       DATE_ADD(DATE(CONCAT(s.`prev_period`, '-01')),
                                                INTERVAL (DAY(CURDATE()) - 1) DAY))
                              END
  GROUP BY s.`user_id`, s.`period`
)
SELECT
  c.`user_id`                              AS `user_id`,
  c.`period`                               AS `period`,
  c.`expense_cents`                        AS `expense_cents`,
  c.`income_cents`                         AS `income_cents`,
  c.`income_cents` - c.`expense_cents`     AS `balance_cents`,
  p.`expense_cents`                        AS `prev_expense_cents`,
  p.`income_cents`                         AS `prev_income_cents`,
  CASE WHEN p.`expense_cents` IS NULL OR p.`expense_cents` = 0 THEN NULL
       ELSE ROUND((c.`expense_cents` - p.`expense_cents`) * 100 / p.`expense_cents`, 1)
  END                                      AS `expense_delta_pct`,
  CASE WHEN p.`income_cents` IS NULL OR p.`income_cents` = 0 THEN NULL
       ELSE ROUND((c.`income_cents` - p.`income_cents`) * 100 / p.`income_cents`, 1)
  END                                      AS `income_delta_pct`
FROM `cur` c
JOIN `prev` p ON p.`user_id` = c.`user_id` AND p.`period` = c.`period`;


-- ==========================================================================
-- v_daily_average —— 日均支出
-- --------------------------------------------------------------------------
-- 对应 core/stats.js：dailyAverage()
--   日均支出 = 支出合计 ÷ 当月已过天数（不整月按 30 算，FR-05.2）
--
-- elapsed_days 的分支照抄 date.js 的 elapsedDays()：
--   今天早于月初 → 0（该月还没开始）
--   今天晚于月末 → 该月总天数
--   否则         → 今天是几号就是几天（含今天）
-- ==========================================================================
CREATE OR REPLACE VIEW `v_daily_average` AS
WITH `days` AS (
  SELECT
    s.`user_id`,
    s.`period`,
    CASE
      WHEN CURDATE() < s.`cur_start` THEN 0
      WHEN CURDATE() > s.`cur_end`   THEN DAY(s.`cur_end`)
      ELSE DAY(CURDATE())
    END AS `elapsed_days`
  FROM (
    SELECT
      `user_id`,
      DATE_FORMAT(`trans_date`, '%Y-%m') AS `period`,
      -- 同组内月份相同，取 MIN() 避免在 GROUP BY 外引用非聚合列
      MIN(`trans_date`)                  AS `cur_start`,
      LAST_DAY(MIN(`trans_date`))        AS `cur_end`
    FROM `transactions`
    GROUP BY `user_id`, DATE_FORMAT(`trans_date`, '%Y-%m')
  ) s
)
SELECT
  m.`user_id`                              AS `user_id`,
  m.`period`                               AS `period`,
  m.`expense_cents`                        AS `expense_cents`,
  d.`elapsed_days`                         AS `elapsed_days`,
  CASE WHEN d.`elapsed_days` = 0 THEN 0
       ELSE ROUND(m.`expense_cents` / d.`elapsed_days`)
  END                                      AS `daily_average_cents`
FROM `v_monthly_summary` m
JOIN `days` d ON d.`user_id` = m.`user_id` AND d.`period` = m.`period`;


-- ==========================================================================
-- v_category_monthly —— 分类月度聚合
-- --------------------------------------------------------------------------
-- 对应 core/stats.js：byCategory() 的聚合部分（不含占比、不含合并小项）
--
-- LEFT JOIN 分类表：分类「只停用不删除」（FR-03.9），理论上不会丢关联；
-- 用 LEFT JOIN 兜底，万一出现孤儿账单也不会让整行消失。
-- ==========================================================================
CREATE OR REPLACE VIEW `v_category_monthly` AS
SELECT
  t.`user_id`                              AS `user_id`,
  DATE_FORMAT(t.`trans_date`, '%Y-%m')     AS `period`,
  t.`type`                                 AS `type`,
  t.`category_id`                          AS `category_id`,
  c.`name`                                 AS `category_name`,
  c.`icon`                                 AS `category_icon`,
  c.`color`                                AS `category_color`,
  c.`token`                                AS `category_token`,
  c.`archived`                             AS `category_archived`,
  SUM(t.`amount_cents`)                    AS `amount_cents`,
  COUNT(*)                                 AS `txn_count`
FROM `transactions` t
LEFT JOIN `categories` c
  ON c.`id`      = t.`category_id`
 AND c.`user_id` = t.`user_id`
GROUP BY
  t.`user_id`, DATE_FORMAT(t.`trans_date`, '%Y-%m'), t.`type`, t.`category_id`,
  c.`name`, c.`icon`, c.`color`, c.`token`, c.`archived`;


-- ==========================================================================
-- v_category_share —— 分类占比
-- --------------------------------------------------------------------------
-- 对应 core/stats.js：byCategory() 的 percent 计算
--   percent = 该分类金额 ÷ 同月同类型的总额 × 100，保留 1 位小数
--
-- 分母是「同 user + 同 period + 同 type」的合计——即前端 byCategory(opts.type)
-- 里 total = money.sum(list) 的那个 list，列表已被 type 过滤过。
--
-- 前端还有个 mergeSmall 逻辑（分类数 > 8 时把占比 < 2% 的合并成「其他」，
-- FR-05.10）。那是**纯展示层**的收窄，且合并口径依赖当期分类数量，
-- 放进视图反而会丢信息，故不固化——需要时在查询侧再包一层。
-- ==========================================================================
CREATE OR REPLACE VIEW `v_category_share` AS
SELECT
  m.`user_id`                              AS `user_id`,
  m.`period`                               AS `period`,
  m.`type`                                 AS `type`,
  m.`category_id`                          AS `category_id`,
  m.`category_name`                        AS `category_name`,
  m.`category_icon`                        AS `category_icon`,
  m.`category_color`                       AS `category_color`,
  m.`category_token`                       AS `category_token`,
  m.`category_archived`                    AS `category_archived`,
  m.`amount_cents`                         AS `amount_cents`,
  m.`txn_count`                            AS `txn_count`,
  t.`period_total_cents`                   AS `period_total_cents`,
  CASE WHEN t.`period_total_cents` = 0 THEN 0
       ELSE ROUND(m.`amount_cents` * 100 / t.`period_total_cents`, 1)
  END                                      AS `percent`
FROM `v_category_monthly` m
JOIN (
  SELECT `user_id`, `period`, `type`, SUM(`amount_cents`) AS `period_total_cents`
  FROM `v_category_monthly`
  GROUP BY `user_id`, `period`, `type`
) t
  ON t.`user_id` = m.`user_id`
 AND t.`period`  = m.`period`
 AND t.`type`    = m.`type`;


-- ==========================================================================
-- v_daily_trend —— 每日趋势（零填充）
-- --------------------------------------------------------------------------
-- 对应 core/stats.js：dailySeries()
--   当月 1 日到月末逐日金额，未记账的日期填 0（FR-05.13）
--
-- 前端是「先生成整月日历再回填金额」，这里用递归 CTE 生成日历，
-- 再 LEFT JOIN 真实金额，效果一致。
--
-- CTE 递归深度上限由 cte_max_recursion_depth 控制（默认 1000），
-- 一个月最多 31 层，余量充足。
-- ==========================================================================
CREATE OR REPLACE VIEW `v_daily_trend` AS
WITH RECURSIVE `months` AS (
  SELECT DISTINCT `user_id`, DATE_FORMAT(`trans_date`, '%Y-%m') AS `period`
  FROM `transactions`
),
`calendar` AS (
  SELECT
    `user_id`,
    `period`,
    1 AS `day_num`,
    CAST(CONCAT(`period`, '-01') AS DATE) AS `cal_date`
  FROM `months`
  UNION ALL
  SELECT
    `user_id`,
    `period`,
    `day_num` + 1,
    DATE_ADD(`cal_date`, INTERVAL 1 DAY)
  FROM `calendar`
  WHERE `day_num` < DAY(LAST_DAY(`cal_date`))
),
`daily` AS (
  SELECT
    `user_id`,
    `trans_date`,
    SUM(CASE WHEN `type` = 'expense' THEN `amount_cents` ELSE 0 END) AS `expense_cents`,
    SUM(CASE WHEN `type` = 'income'  THEN `amount_cents` ELSE 0 END) AS `income_cents`,
    COUNT(*) AS `txn_count`
  FROM `transactions`
  GROUP BY `user_id`, `trans_date`
)
SELECT
  c.`user_id`                                   AS `user_id`,
  c.`period`                                    AS `period`,
  c.`day_num`                                   AS `day_num`,
  DATE_FORMAT(c.`cal_date`, '%Y-%m-%d')         AS `trans_date`,
  COALESCE(d.`expense_cents`, 0)                AS `expense_cents`,
  COALESCE(d.`income_cents`, 0)                 AS `income_cents`,
  COALESCE(d.`txn_count`, 0)                    AS `txn_count`
FROM `calendar` c
LEFT JOIN `daily` d
  ON d.`user_id`    = c.`user_id`
 AND d.`trans_date` = c.`cal_date`;


-- ==========================================================================
-- v_budget_progress —— 预算进度
-- --------------------------------------------------------------------------
-- 对应 core/stats.js：budgetProgress() + budgetState() + categoryBudgets()
--
-- 三档状态严格照抄 stats.budgetState()（阈值是 80% / 100%）：
--   < 80%  normal（进度正常）
--   ≥ 80%  warning（接近超支）
--   > 100% over（已超支）
--
-- ⚠ 判定用的是**四舍五入后**的百分比，不是精确值——前端 budgetState(percent)
--   收到的 percent 来自 money.percent()，已经四舍五入到 1 位小数了。
--   这里必须同样先 ROUND(...,1) 再比较，否则 79.96% 会被判成 warning，
--   和前端对不上。
--
-- 月度总预算（category_id IS NULL）单独取该期**全部**支出，
-- 分类预算取该期该分类的支出——两个维度不能混。
-- ==========================================================================
CREATE OR REPLACE VIEW `v_budget_progress` AS
WITH `cat_spent` AS (
  SELECT
    `user_id`,
    DATE_FORMAT(`trans_date`, '%Y-%m') AS `period`,
    `category_id`,
    SUM(`amount_cents`)                AS `spent_cents`
  FROM `transactions`
  WHERE `type` = 'expense'
  GROUP BY `user_id`, DATE_FORMAT(`trans_date`, '%Y-%m'), `category_id`
),
`total_spent` AS (
  SELECT
    `user_id`,
    DATE_FORMAT(`trans_date`, '%Y-%m') AS `period`,
    SUM(`amount_cents`)                AS `spent_cents`
  FROM `transactions`
  WHERE `type` = 'expense'
  GROUP BY `user_id`, DATE_FORMAT(`trans_date`, '%Y-%m')
),
`joined` AS (
  SELECT
    b.`user_id`,
    b.`period`,
    b.`category_id`,
    c.`name`   AS `category_name`,
    c.`icon`   AS `category_icon`,
    c.`color`  AS `category_color`,
    c.`token`  AS `category_token`,
    b.`amount_cents` AS `budget_cents`,
    CASE WHEN b.`category_id` IS NULL
         THEN COALESCE(t.`spent_cents`, 0)
         ELSE COALESCE(s.`spent_cents`, 0)
    END AS `spent_cents`
  FROM `budgets` b
  LEFT JOIN `categories` c
    ON c.`id`      = b.`category_id`
   AND c.`user_id` = b.`user_id`
  LEFT JOIN `cat_spent` s
    ON s.`user_id`    = b.`user_id`
   AND s.`period`     = b.`period`
   AND s.`category_id` = b.`category_id`
  LEFT JOIN `total_spent` t
    ON t.`user_id` = b.`user_id`
   AND t.`period`  = b.`period`
),
`calc` AS (
  SELECT
    j.*,
    ROUND(j.`spent_cents` * 100 / j.`budget_cents`, 1) AS `percent`
  FROM `joined` j
)
SELECT
  c.`user_id`                              AS `user_id`,
  c.`period`                               AS `period`,
  c.`category_id`                          AS `category_id`,
  c.`category_name`                        AS `category_name`,
  c.`category_icon`                        AS `category_icon`,
  c.`category_color`                       AS `category_color`,
  c.`category_token`                       AS `category_token`,
  c.`budget_cents`                         AS `budget_cents`,
  c.`spent_cents`                          AS `spent_cents`,
  c.`budget_cents` - c.`spent_cents`       AS `remaining_cents`,
  c.`percent`                              AS `percent`,
  CASE
    WHEN c.`percent` >  100 THEN 'over'
    WHEN c.`percent` >=  80 THEN 'warning'
    ELSE 'normal'
  END                                      AS `budget_state`
FROM `calc` c;


-- ==========================================================================
-- v_category_summary —— 单分类跨月汇总（报表下钻用）
-- --------------------------------------------------------------------------
-- 对应 PRD §5.3 P5「分类占比下钻」：某分类下的明细与趋势。
-- ==========================================================================
CREATE OR REPLACE VIEW `v_category_summary` AS
SELECT
  t.`user_id`                              AS `user_id`,
  t.`category_id`                          AS `category_id`,
  c.`name`                                 AS `category_name`,
  c.`icon`                                 AS `category_icon`,
  c.`color`                                AS `category_color`,
  c.`token`                                AS `category_token`,
  c.`archived`                             AS `category_archived`,
  COUNT(*)                                 AS `txn_count`,
  SUM(t.`amount_cents`)                    AS `total_cents`,
  MIN(t.`trans_date`)                      AS `first_date`,
  MAX(t.`trans_date`)                      AS `last_date`
FROM `transactions` t
LEFT JOIN `categories` c
  ON c.`id`      = t.`category_id`
 AND c.`user_id` = t.`user_id`
GROUP BY t.`user_id`, t.`category_id`,
         c.`name`, c.`icon`, c.`color`, c.`token`, c.`archived`;

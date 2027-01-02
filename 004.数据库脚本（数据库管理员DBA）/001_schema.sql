-- ==========================================================================
-- 简账 · 个人记账产品 —— 数据库结构 DDL
-- --------------------------------------------------------------------------
-- 规格来源：001.产品PRD（产品经理）/个人记账产品PRD-v1.0.md
--           003.前端代码（前端工程师）/frontend/assets/js/
-- 对应前端：core/stats.js（口径）、core/money.js（金额）、core/auth.js（应用锁）
--
-- 设计约束（均来自 PRD，不是本脚本自行发明的规则）：
--   · §7.1  金额一律整数「分」，禁止浮点（FR-09.12）
--   · §7.1  主键用 UUID v4，禁止自增——为第二版云同步预留
--   · §7.1  记账日期是「本地日期不带时区」，避免跨时区偏移一天
--   · §7.7  引用完整性由应用层保证，**不建数据库级外键约束**
--   · §7.6  维护 schemaVersion，支持数据版本迁移
--
-- 执行顺序：001_schema.sql → 002_seed.sql → 003_views.sql
-- ==========================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS `jz`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE `jz`;


-- ==========================================================================
-- 1. users —— 用户
-- --------------------------------------------------------------------------
-- 对应 core/auth.js 的本机应用锁。当前实现把账号存在 localStorage 的
-- jz.auth.* 里；搬到服务端后此表承接，字段与 localStorage 的键一一对应。
--
-- 注意：用户名按 PRD §6.8 / Q4「不涉及云端账号」的定位，**仅用于展示，
-- 不参与校验**（core/auth.js signIn 里用户名比对被刻意跳过）。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `users` (
  `id`              CHAR(36)     NOT NULL                COMMENT '用户 ID，UUID v4（PRD §7.1 不用自增，为云同步预留）',
  `username`        VARCHAR(20)  NOT NULL                COMMENT '用户名，最长 20 字符（core/auth.js RULES.usernameMax）。仅展示，不参与校验',
  `salt`            VARCHAR(32)  NOT NULL                COMMENT '盐，randomHex(16) 的 32 位十六进制（core/auth.js）',
  `password_hash`   VARCHAR(64)  NOT NULL                COMMENT '密码哈希。安全上下文为 SHA-256 十六进制；非安全上下文 core/auth.js 降级为 16 位双路 FNV-1a',
  `recovery_hash`   VARCHAR(64)  NOT NULL                COMMENT '恢复码哈希。与 password_hash 共用同一 salt（沿用 core/auth.js 现状，见 README「已知取舍」）',
  `lock_enabled`    BOOLEAN   NOT NULL DEFAULT 1      COMMENT '应用锁开关。对应 localStorage 的 jz.auth.enabled',
  `remember_until`  BIGINT       NULL     DEFAULT NULL   COMMENT '「记住我」到期时间（UTC 毫秒）。core/auth.js 中有效期 30 天',
  `failed_attempts` INT          NOT NULL DEFAULT 0      COMMENT '连续验证失败次数，服务端可据此限流',
  `last_login_at`   BIGINT       NULL     DEFAULT NULL   COMMENT '最后一次验证成功的时间（UTC 毫秒）',
  `created_at`      BIGINT       NOT NULL                COMMENT '创建时间，UTC 毫秒时间戳（PRD §7.1）',
  `updated_at`      BIGINT       NOT NULL                COMMENT '更新时间，UTC 毫秒时间戳（PRD §7.1）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_username` (`username`)            COMMENT '用户名唯一',
  KEY `idx_users_created_at` (`created_at`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='用户（PRD §7 数据模型之外，源自 core/auth.js 的应用锁）';


-- ==========================================================================
-- 2. categories —— 分类
-- --------------------------------------------------------------------------
-- 对应 PRD §7.2。FR-03.9 / §6.3.4：分类一律不做物理删除，只做停用
-- （archived=1），因此 transactions.category_id 的引用永远有效。
--
-- 字段名与 PRD 的两处差异（MySQL 保留字 / 前端实现）：
--   PRD 的 `order`  → 本表 `sort_order`（ORDER 是 MySQL 保留字）
--   PRD 的 `color`  → 本表 `color`（十六进制）+ `token`（设计令牌键）
--
-- ⚠ 主键是 (user_id, id) 而不是 (id)：
--   预设分类用固定 ID（exp_food 等），但**每个用户都要有一份自己的预设分类**。
--   如果主键只有 id，第二个注册的用户插 exp_food 就会撞主键。
--   改成复合主键后，exp_food 在每个用户下各存一份，互不干扰。
--   引用 transactions.category_id / budgets.category_id 时必须同时带 user_id，
--   这与 PRD §7.7「不建外键、引用完整性由应用层保证」一致——
--   003_views.sql 里的 JOIN 也都是 (id, user_id) 双条件，已经是多用户就绪的写法。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `categories` (
  `id`          VARCHAR(64)  NOT NULL              COMMENT '分类 ID。预设为固定 ID（exp_food 等），自定义为 c_ + UUID（PRD §7.2）',
  `user_id`     CHAR(36)     NOT NULL              COMMENT '归属用户 ID',
  `name`        VARCHAR(8)   NOT NULL              COMMENT '名称，1~8 个字符（FR-03.3）',
  `type`        ENUM('expense','income') NOT NULL  COMMENT '收支类型',
  `icon`        VARCHAR(32)  NOT NULL              COMMENT 'emoji 字符（FR-03.10 / FR-03.11）',
  `color`       CHAR(7)      NOT NULL DEFAULT '#64748B' COMMENT '色值，如 #FF6B6B（PRD §7.2）。分类色的唯一真源',
  `token`       VARCHAR(32)  NULL                  COMMENT '设计令牌键，对应 tokens.css 的 --cat-<token>。预设分类有值；自定义分类为空，前端改用 color 内联',
  `sort_order`  INT          NOT NULL DEFAULT 0    COMMENT '排序权重，数值越小越靠前（FR-03.4）',
  `archived`    BOOLEAN   NOT NULL DEFAULT 0    COMMENT '是否已停用。停用后不出现在记账页，历史账单照常统计（FR-03.6）',
  `is_preset`   BOOLEAN   NOT NULL DEFAULT 0    COMMENT '是否预设分类',
  `is_fallback` BOOLEAN   NOT NULL DEFAULT 0    COMMENT '是否兜底「其他」分类，不可停用（FR-03.9）',
  `created_at`  BIGINT       NOT NULL              COMMENT '创建时间，UTC 毫秒时间戳',
  `updated_at`  BIGINT       NOT NULL              COMMENT '更新时间，UTC 毫秒时间戳',
  PRIMARY KEY (`user_id`, `id`),
  UNIQUE KEY `uk_categories_name` (`user_id`, `type`, `name`) COMMENT '同一类型下名称唯一（FR-03.2）',
  KEY `idx_categories_user` (`user_id`, `type`, `archived`, `sort_order`) COMMENT '记账页宫格按序取用',
  CONSTRAINT `ck_categories_name_len` CHECK (CHAR_LENGTH(`name`) BETWEEN 1 AND 8),
  CONSTRAINT `ck_categories_color`     CHECK (`color` REGEXP '^#[0-9A-Fa-f]{6}$')
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='分类（PRD §7.2）';


-- ==========================================================================
-- 3. payment_methods —— 支付方式
-- --------------------------------------------------------------------------
-- 对应 PRD §7.4。MVP 中仅作标签，不参与余额计算（§6.7）。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `payment_methods` (
  `id`         VARCHAR(64) NOT NULL             COMMENT '支付方式 ID，预设为固定 ID（pm_wechat 等）',
  `user_id`    CHAR(36)    NOT NULL             COMMENT '归属用户 ID',
  `name`       VARCHAR(8)  NOT NULL             COMMENT '名称，最长 8 个字符（PRD §7.4）',
  `icon`       VARCHAR(32) NOT NULL             COMMENT 'emoji',
  `sort_order` INT         NOT NULL DEFAULT 0   COMMENT '排序权重，数值越小越靠前',
  `archived`   BOOLEAN  NOT NULL DEFAULT 0   COMMENT '是否已停用。规则与分类一致：不做物理删除（§6.7）',
  `created_at` BIGINT      NOT NULL             COMMENT '创建时间，UTC 毫秒时间戳',
  `updated_at` BIGINT      NOT NULL             COMMENT '更新时间，UTC 毫秒时间戳',
  PRIMARY KEY (`user_id`, `id`),
  UNIQUE KEY `uk_payment_methods_name` (`user_id`, `name`),
  KEY `idx_payment_methods_user` (`user_id`, `archived`, `sort_order`),
  CONSTRAINT `ck_payment_methods_name_len` CHECK (CHAR_LENGTH(`name`) BETWEEN 1 AND 8)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='支付方式（PRD §7.4）';


-- ==========================================================================
-- 4. transactions —— 账单流水
-- --------------------------------------------------------------------------
-- 对应 PRD §7.1。全站最核心的表。
--
-- 金额：amount_cents 为整数分。上界取 core/money.js MAX_CENTS
--       = 9,999,999,999 分 = 99,999,999.99 元（PRD §6.1.3）。
-- 日期：trans_date 用 DATE 类型——DATE 本身不带时区，与 PRD「本地日期」
--       的定义天然吻合，绕开 CLAUDE.md 提到的跨时区偏移一天的问题。
-- 引用：category_id / payment_method_id 是逻辑外键，按 PRD §7.7 不建 FK。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `transactions` (
  `id`                CHAR(36)     NOT NULL           COMMENT '主键，UUID v4，禁止自增（PRD §7.1）',
  `user_id`           CHAR(36)     NOT NULL           COMMENT '归属用户 ID',
  `type`              ENUM('expense','income') NOT NULL COMMENT '收支类型',
  `amount_cents`      BIGINT       NOT NULL           COMMENT '金额，单位：分（整数）。¥32.00 → 3200。FR-09.12 禁止浮点',
  `category_id`       VARCHAR(64)  NOT NULL           COMMENT '分类 ID，逻辑外键 → categories.id',
  `trans_date`        DATE         NOT NULL           COMMENT '记账日期，本地日期不带时区（PRD §7.1）',
  `payment_method_id` VARCHAR(64)  NULL               COMMENT '支付方式 ID，可空。逻辑外键 → payment_methods.id',
  `note`              VARCHAR(100) NOT NULL DEFAULT '' COMMENT '备注，最长 100 字符，默认空字符串（PRD §7.1；前端 record-drawer.js maxlength=100）',
  `created_at`        BIGINT       NOT NULL           COMMENT '创建时间，UTC 毫秒时间戳',
  `updated_at`        BIGINT       NOT NULL           COMMENT '更新时间，UTC 毫秒时间戳',
  PRIMARY KEY (`id`),
  KEY `idx_tx_user_date`      (`user_id`, `trans_date`)                   COMMENT '列表主查询（PRD §7.1 指定的索引）',
  KEY `idx_tx_user_cat_date`  (`user_id`, `category_id`, `trans_date`)    COMMENT '分类统计与占比下钻',
  KEY `idx_tx_user_type_date` (`user_id`, `type`, `trans_date`)           COMMENT '收支筛选',
  KEY `idx_tx_user_created`   (`user_id`, `created_at`)                   COMMENT '按创建时间排序',
  CONSTRAINT `ck_tx_amount_range` CHECK (`amount_cents` BETWEEN 1 AND 9999999999),
  CONSTRAINT `ck_tx_note_len`    CHECK (CHAR_LENGTH(`note`) <= 100)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='账单流水（PRD §7.1）';


-- ==========================================================================
-- 5. budgets —— 预算
-- --------------------------------------------------------------------------
-- 对应 PRD §7.3。category_id 为 NULL 表示月度总预算。
--
-- ⚠ MySQL 的一个坑：唯一索引不约束 NULL——多行 category_id IS NULL 会被
--   视为互不冲突，导致同一 period 可以插入多条「总预算」。
--   解决办法是加一个 STORED 生成列 category_key = COALESCE(category_id, '')
--   并把唯一索引建在它上面。这样 (period, categoryId) 才真正唯一。
--   生成列不占存储、不参与 SELECT * 的业务语义（值恒等于 category_id 或 ''）。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `budgets` (
  `id`           CHAR(36)     NOT NULL           COMMENT '主键，UUID',
  `user_id`      CHAR(36)     NOT NULL           COMMENT '归属用户 ID',
  `period`       CHAR(7)      NOT NULL           COMMENT '预算月份，格式 YYYY-MM',
  `category_id`  VARCHAR(64)  NULL               COMMENT '分类 ID；NULL 表示月度总预算（PRD §7.3）',
  `category_key` VARCHAR(64)  GENERATED ALWAYS AS (COALESCE(`category_id`, '')) STORED
                                                      COMMENT 'NULL 归一化列，仅用于唯一索引：MySQL 唯一索引不约束 NULL',
  `amount_cents` BIGINT       NOT NULL           COMMENT '预算金额，单位：分，必须 > 0（PRD §7.3）',
  `created_at`   BIGINT       NOT NULL           COMMENT '创建时间，UTC 毫秒时间戳',
  `updated_at`   BIGINT       NOT NULL           COMMENT '更新时间，UTC 毫秒时间戳',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_budgets_period_category` (`user_id`, `period`, `category_key`) COMMENT 'PRD §7.3：(period, categoryId) 组合唯一',
  KEY `idx_budgets_user_period` (`user_id`, `period`),
  CONSTRAINT `ck_budgets_amount_positive` CHECK (`amount_cents` > 0),
  CONSTRAINT `ck_budgets_amount_range`     CHECK (`amount_cents` <= 9999999999),
  CONSTRAINT `ck_budgets_period_format`    CHECK (`period` REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$')
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='预算（PRD §7.3）';


-- ==========================================================================
-- 6. user_settings —— 设置（每用户一行）
-- --------------------------------------------------------------------------
-- 对应 PRD §7.5。用「一行一列」而不是键值表：设置项是固定的 10 个键，
-- 且各自有类型与取值范围（theme 限三值、currencySymbol 限符号），
-- 写成列可以直接用 ENUM / CHECK 约束住，键值表则要靠应用层保证。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `user_settings` (
  `user_id`                      CHAR(36)     NOT NULL             COMMENT '用户 ID。每个用户一行（PRD §7.5 单例）',
  `currency_symbol`              VARCHAR(8)   NOT NULL DEFAULT '¥' COMMENT '货币符号。FR-07.1 支持 ¥ / $ / € / £ / HK$',
  `theme`                        ENUM('light','dark','system') NOT NULL DEFAULT 'system' COMMENT '主题。FR-07.2，默认跟随系统',
  `last_backup_at`               BIGINT       NULL     DEFAULT NULL COMMENT '上次导出备份时间（UTC 毫秒）。FR-06.5',
  `backup_remind_dismissed_at`   BIGINT       NULL     DEFAULT NULL COMMENT '上次关闭备份提醒的时间。FR-06.17 点「稍后提醒」后 7 天内不再提示',
  `onboarded`                    BOOLEAN   NOT NULL DEFAULT 0   COMMENT '是否已完成首次引导。FR-08.1',
  `last_used_category_id`        VARCHAR(64)  NULL     DEFAULT NULL COMMENT '上次使用的支出分类',
  `last_used_income_category_id` VARCHAR(64)  NULL     DEFAULT NULL COMMENT '上次使用的收入分类',
  `last_used_payment_method_id`  VARCHAR(64)  NULL     DEFAULT NULL COMMENT '上次使用的支付方式',
  `budget_alert_shown_period`    CHAR(7)      NULL     DEFAULT NULL COMMENT '已展示过 80% 提醒的预算月份，避免重复提示',
  `anonymous_stats_enabled`      BOOLEAN   NOT NULL DEFAULT 0   COMMENT '匿名统计开关，默认关闭（PRD §9.2 方案二）',
  `schema_version`               INT          NOT NULL DEFAULT 1   COMMENT '数据版本号。PRD §7.6，升级时据此执行迁移脚本',
  `created_at`                   BIGINT       NOT NULL             COMMENT '创建时间，UTC 毫秒时间戳',
  `updated_at`                   BIGINT       NOT NULL             COMMENT '更新时间，UTC 毫秒时间戳',
  PRIMARY KEY (`user_id`),
  CONSTRAINT `ck_settings_period_format` CHECK (`budget_alert_shown_period` IS NULL OR `budget_alert_shown_period` REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$')
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='用户设置，每用户一行（PRD §7.5）';


-- ==========================================================================
-- 7. backup_records —— 备份记录
-- --------------------------------------------------------------------------
-- PRD §7.5 只在 settings 里存了一个 lastBackupAt，撑不起 FR-06.18
-- 「设置页常驻显示上次备份时间与数据量」和 FR-06.16「超过 30 天未备份
-- 提醒」，这里记录每次导出的明细。
--
-- 本表是**本地备份流水**，不是埋点上报，所以可以存具体笔数；
-- PRD §9.3「不上报具体笔数」只约束匿名统计事件（见 analytics_events）。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `backup_records` (
  `id`                CHAR(36)      NOT NULL             COMMENT '主键，UUID',
  `user_id`           CHAR(36)      NOT NULL             COMMENT '归属用户 ID',
  `backup_format`     ENUM('json','csv') NOT NULL        COMMENT '备份格式。FR-06.1 JSON 完整备份 / FR-06.2 CSV 明细',
  `file_name`         VARCHAR(255)  NOT NULL             COMMENT '文件名，含时间戳，如 简账备份_20261230_1530.json（FR-06.4）',
  `range_start`       DATE          NULL     DEFAULT NULL COMMENT '导出时间范围起。CSV 支持按范围导出（FR-06.3），JSON 全量时为 NULL',
  `range_end`         DATE          NULL     DEFAULT NULL COMMENT '导出时间范围止',
  `transaction_count` INT           NOT NULL DEFAULT 0   COMMENT '账单笔数。FR-06.18 设置页展示数据量',
  `size_bytes`        BIGINT        NOT NULL DEFAULT 0   COMMENT '文件大小（字节）。FR-06.18 占用空间估算',
  `created_at`        BIGINT        NOT NULL             COMMENT '导出时间，UTC 毫秒时间戳',
  PRIMARY KEY (`id`),
  KEY `idx_backup_records_user` (`user_id`, `created_at`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='备份记录（PRD §6.6）';


-- ==========================================================================
-- 8. analytics_events —— 埋点事件
-- --------------------------------------------------------------------------
-- 对应 PRD §9.3 的 9 类事件。**本表刻意不含任何金额、备注内容、分类名称、
-- 日期字段**——这是 PRD §9.3「不上报的字段」列表的直接落实，财务敏感数据
-- 一律不进这张表。
--
-- 开关默认关闭（user_settings.anonymous_stats_enabled = 0），
-- 且 §9.2 方案一「本地使用统计面板」只靠 transactions 就能算，不依赖本表。
--
-- 主键用自增是本脚本的唯一例外：事件只追加、量大、不需要跨设备同步。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS `analytics_events` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '自增主键。事件表只追加、量大、无需同步，是全文唯一的例外',
  `user_id`     CHAR(36)     NOT NULL             COMMENT '归属用户 ID',
  `event_name`  ENUM('app_launch','record_open','record_saved','record_edited','record_deleted','budget_set','report_viewed','backup_exported','error') NOT NULL
                                                            COMMENT '事件名（PRD §9.3）',
  `event_time`  BIGINT       NOT NULL             COMMENT '事件发生时间，UTC 毫秒时间戳',
  `duration_ms` INT          NULL     DEFAULT NULL COMMENT '耗时（毫秒）',
  `click_count` INT          NULL     DEFAULT NULL COMMENT '点击次数',
  `has_note`    BOOLEAN   NULL     DEFAULT NULL COMMENT '是否填写了备注（只记布尔值，不记内容）',
  `entry_point` VARCHAR(32)  NULL     DEFAULT NULL COMMENT '入口位置',
  `is_undo`     BOOLEAN   NULL     DEFAULT NULL COMMENT '删除账单后是否撤销',
  `is_first`    BOOLEAN   NULL     DEFAULT NULL COMMENT '是否首次设置预算',
  `event_format` VARCHAR(16) NULL     DEFAULT NULL COMMENT '备份格式（json / csv）',
  `count_range` VARCHAR(16)  NULL     DEFAULT NULL COMMENT '账单笔数区间。PRD §9.3 要求不记具体笔数，只记区间',
  `platform`    VARCHAR(16)  NULL     DEFAULT NULL COMMENT '平台（ios / android / web / desktop）',
  `app_version` VARCHAR(16)  NULL     DEFAULT NULL COMMENT '应用版本号',
  `error_type`  VARCHAR(64)  NULL     DEFAULT NULL COMMENT '错误类型',
  `error_code`  VARCHAR(32)  NULL     DEFAULT NULL COMMENT '错误码',
  `created_at`  BIGINT       NOT NULL             COMMENT '入库时间，UTC 毫秒时间戳',
  PRIMARY KEY (`id`),
  KEY `idx_analytics_user_time` (`user_id`, `event_time`),
  KEY `idx_analytics_name_time` (`event_name`, `event_time`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci
  COMMENT='匿名埋点事件（PRD §9.3）';


-- ==========================================================================
-- 迁移：categories / payment_methods 的主键改为 (user_id, id)
-- --------------------------------------------------------------------------
-- 为什么需要这一段：`CREATE TABLE IF NOT EXISTS` **不会修改已存在的表**。
-- 早期版本这两张表的主键是 (id)，而预设分类用固定 ID（exp_food、pm_wechat），
-- 于是多用户下第二个用户插预设分类就会撞主键。改成复合主键后，
-- exp_food 在每个用户下各存一份。
--
-- 幂等：已经是复合主键就什么都不做，所以本脚本可以重复执行。
--
-- 只用普通语句（不用 DELIMITER / 存储过程），这样 mysql 命令行和
-- mysql2 的 multipleStatements 两种执行方式都能跑。
-- ==========================================================================

-- categories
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

-- payment_methods
SET @pk := (
  SELECT GROUP_CONCAT(`COLUMN_NAME` ORDER BY `SEQ_IN_INDEX` SEPARATOR ',')
    FROM `information_schema`.`STATISTICS`
   WHERE `TABLE_SCHEMA` = DATABASE()
     AND `TABLE_NAME`   = 'payment_methods'
     AND `INDEX_NAME`   = 'PRIMARY'
);
SET @sql := IF(@pk = 'id',
  'ALTER TABLE `payment_methods` DROP PRIMARY KEY, ADD PRIMARY KEY (`user_id`, `id`)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

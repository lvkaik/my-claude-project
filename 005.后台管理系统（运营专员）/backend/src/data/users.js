/**
 * 用户数据访问（只读）。
 * 凭证字段（salt / password_hash / recovery_hash）永不出现在任何查询结果里（PRD FR-A03.18）。
 */
import { pool } from '../db/pool.js';
import { num } from '../core/money.js';
import {
  todayStr,
  elapsedDays,
  startOfDayMs,
  endOfDayMs,
} from '../core/date.js';
import {
  str,
  enumParam,
  likePattern,
  parsePagination,
  parseDateRange,
} from '../core/validate.js';

const USER_SORT_MAP = {
  createdAt: 'u.created_at',
  lastLoginAt: 'u.last_login_at',
  expense: 't.expense_cents',
  income: 't.income_cents',
  txCount: 't.tx_count',
  username: 'u.username',
};

const USER_FROM = `
  FROM users u
  LEFT JOIN (
    SELECT user_id,
           COUNT(*) AS tx_count,
           SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END) AS expense_cents,
           SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END) AS income_cents,
           MAX(trans_date) AS last_tx_date
      FROM transactions
     GROUP BY user_id
  ) t ON t.user_id = u.id
`;

/** 构建用户列表筛选条件，供列表与导出复用 */
export function buildUserQuery(query) {
  const where = [];
  const params = [];

  const q = str(query.q, 60);
  if (q) {
    where.push('(u.username LIKE ? OR u.id = ?)');
    params.push(likePattern(q), q);
  }

  const regRange = parseDateRange(query.registeredFrom, query.registeredTo);
  if (regRange.from) {
    where.push('u.created_at >= ?');
    params.push(startOfDayMs(regRange.from));
  }
  if (regRange.to) {
    where.push('u.created_at <= ?');
    params.push(endOfDayMs(regRange.to));
  }

  const loginRange = parseDateRange(query.lastLoginFrom, query.lastLoginTo);
  if (loginRange.from) {
    where.push('u.last_login_at >= ?');
    params.push(startOfDayMs(loginRange.from));
  }
  if (loginRange.to) {
    where.push('u.last_login_at <= ?');
    params.push(endOfDayMs(loginRange.to));
  }

  const lockEnabled = enumParam(query.lockEnabled, ['1', '0'], '');
  if (lockEnabled === '1') where.push('u.lock_enabled = 1');
  if (lockEnabled === '0') where.push('u.lock_enabled = 0');

  const hasTransactions = enumParam(query.hasTransactions, ['1', '0'], '');
  if (hasTransactions === '1') where.push('COALESCE(t.tx_count, 0) > 0');
  if (hasTransactions === '0') where.push('COALESCE(t.tx_count, 0) = 0');

  const sortCol = USER_SORT_MAP[query.sortBy] || USER_SORT_MAP.createdAt;
  const sortDir = query.sortDir === 'asc' ? 'ASC' : 'DESC';

  return {
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
    params,
    orderSql: `ORDER BY (${sortCol} IS NULL) ASC, ${sortCol} ${sortDir}, u.created_at DESC, u.id ASC`,
    fromSql: USER_FROM,
  };
}

function mapUserRow(row) {
  return {
    id: row.id,
    username: row.username,
    lockEnabled: Boolean(Number(row.lock_enabled)),
    failedAttempts: num(row.failed_attempts),
    lastLoginAt: row.last_login_at === null ? null : num(row.last_login_at),
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
    txCount: num(row.tx_count),
    expenseCents: num(row.expense_cents),
    incomeCents: num(row.income_cents),
    balanceCents: num(row.income_cents) - num(row.expense_cents),
    lastTxDate: row.last_tx_date || null,
  };
}

/** 用户列表：分页 + 当前筛选汇总 */
export async function listUsers(query) {
  const { whereSql, params, orderSql, fromSql } = buildUserQuery(query);
  const { page, pageSize, offset } = parsePagination(query);

  const [[summaryRow]] = await pool.query(
    `SELECT COUNT(*) AS total_users,
            COALESCE(SUM(CASE WHEN COALESCE(t.tx_count, 0) > 0 THEN 1 ELSE 0 END), 0) AS with_tx_users,
            COALESCE(SUM(t.expense_cents), 0) AS expense_cents,
            COALESCE(SUM(t.income_cents), 0) AS income_cents
       ${fromSql} ${whereSql}`,
    params,
  );

  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.lock_enabled, u.failed_attempts,
            u.last_login_at, u.created_at, u.updated_at,
            COALESCE(t.tx_count, 0) AS tx_count,
            COALESCE(t.expense_cents, 0) AS expense_cents,
            COALESCE(t.income_cents, 0) AS income_cents,
            t.last_tx_date
       ${fromSql} ${whereSql} ${orderSql}
      LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  return {
    items: rows.map(mapUserRow),
    total: num(summaryRow?.total_users),
    page,
    pageSize,
    summary: {
      totalUsers: num(summaryRow?.total_users),
      withTxUsers: num(summaryRow?.with_tx_users),
      expenseCents: num(summaryRow?.expense_cents),
      incomeCents: num(summaryRow?.income_cents),
    },
  };
}

/** 用户详情基础信息 + 收支概览 + 设置 */
export async function getUserDetail(id) {
  const userId = str(id, 64);
  const [userRows] = await pool.query(
    `SELECT id, username, lock_enabled, failed_attempts, remember_until,
            last_login_at, created_at, updated_at
       FROM users
      WHERE id = ?
      LIMIT 1`,
    [userId],
  );
  if (!userRows[0]) return null;

  const row = userRows[0];
  const [[summaryRow]] = await pool.query(
    `SELECT COUNT(*) AS tx_count,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents,
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN 1 ELSE 0 END), 0) AS expense_count,
            COALESCE(SUM(CASE WHEN type = 'income' THEN 1 ELSE 0 END), 0) AS income_count,
            COUNT(DISTINCT trans_date) AS active_days,
            COUNT(DISTINCT DATE_FORMAT(trans_date, '%Y-%m')) AS active_months,
            MIN(trans_date) AS first_tx_date,
            MAX(trans_date) AS last_tx_date,
            MAX(created_at) AS last_tx_created_at
       FROM transactions
      WHERE user_id = ?`,
    [userId],
  );

  const [settingRows] = await pool.query(
    `SELECT currency_symbol, theme, last_backup_at, backup_remind_dismissed_at,
            onboarded, last_used_category_id, last_used_income_category_id,
            last_used_payment_method_id, budget_alert_shown_period,
            anonymous_stats_enabled, schema_version, created_at, updated_at
       FROM user_settings
      WHERE user_id = ?
      LIMIT 1`,
    [userId],
  );
  const s = settingRows[0];

  return {
    user: {
      id: row.id,
      username: row.username,
      lockEnabled: Boolean(Number(row.lock_enabled)),
      failedAttempts: num(row.failed_attempts),
      rememberUntil: row.remember_until === null ? null : num(row.remember_until),
      lastLoginAt: row.last_login_at === null ? null : num(row.last_login_at),
      createdAt: num(row.created_at),
      updatedAt: num(row.updated_at),
    },
    summary: {
      txCount: num(summaryRow?.tx_count),
      expenseCents: num(summaryRow?.expense_cents),
      incomeCents: num(summaryRow?.income_cents),
      balanceCents: num(summaryRow?.income_cents) - num(summaryRow?.expense_cents),
      expenseCount: num(summaryRow?.expense_count),
      incomeCount: num(summaryRow?.income_count),
      activeDays: num(summaryRow?.active_days),
      activeMonths: num(summaryRow?.active_months),
      firstTxDate: summaryRow?.first_tx_date || null,
      lastTxDate: summaryRow?.last_tx_date || null,
      lastTxCreatedAt: summaryRow?.last_tx_created_at === null || summaryRow?.last_tx_created_at === undefined
        ? null
        : num(summaryRow.last_tx_created_at),
    },
    settings: s ? {
      currencySymbol: s.currency_symbol,
      theme: s.theme,
      lastBackupAt: s.last_backup_at === null ? null : num(s.last_backup_at),
      backupRemindDismissedAt: s.backup_remind_dismissed_at === null ? null : num(s.backup_remind_dismissed_at),
      onboarded: Boolean(Number(s.onboarded)),
      lastUsedCategoryId: s.last_used_category_id,
      lastUsedIncomeCategoryId: s.last_used_income_category_id,
      lastUsedPaymentMethodId: s.last_used_payment_method_id,
      budgetAlertShownPeriod: s.budget_alert_shown_period,
      anonymousStatsEnabled: Boolean(Number(s.anonymous_stats_enabled)),
      schemaVersion: num(s.schema_version),
      createdAt: num(s.created_at),
      updatedAt: num(s.updated_at),
    } : null,
  };
}

export async function getUserMonthly(id) {
  const userId = str(id, 64);
  const today = todayStr();
  const [rows] = await pool.query(
    `SELECT period, expense_cents, income_cents, balance_cents,
            expense_count, income_count, txn_count
       FROM v_monthly_summary
      WHERE user_id = ?
      ORDER BY period DESC`,
    [userId],
  );
  return rows.map((row) => {
    const days = elapsedDays(row.period, today);
    return {
      period: row.period,
      expenseCents: num(row.expense_cents),
      incomeCents: num(row.income_cents),
      balanceCents: num(row.balance_cents),
      expenseCount: num(row.expense_count),
      incomeCount: num(row.income_count),
      txnCount: num(row.txn_count),
      elapsedDays: days,
      dailyAverageCents: days ? Math.round(num(row.expense_cents) / days) : 0,
    };
  });
}

export async function getUserBudgets(id) {
  const userId = str(id, 64);
  const [rows] = await pool.query(
    `SELECT period, category_id, category_name, category_icon, category_color,
            category_token, budget_cents, spent_cents, remaining_cents, percent, budget_state
       FROM v_budget_progress
      WHERE user_id = ?
      ORDER BY period DESC, (category_id IS NULL) DESC, percent DESC`,
    [userId],
  );
  return rows.map((row) => ({
    period: row.period,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    categoryToken: row.category_token,
    budgetCents: num(row.budget_cents),
    spentCents: num(row.spent_cents),
    remainingCents: num(row.remaining_cents),
    percent: row.percent === null ? null : Number(row.percent),
    budgetState: row.budget_state,
  }));
}

export async function getUserCategories(id) {
  const userId = str(id, 64);
  const [categories] = await pool.query(
    `SELECT c.id, c.name, c.type, c.icon, c.color, c.token, c.sort_order,
            c.archived, c.is_preset, c.is_fallback,
            COALESCE(x.tx_count, 0) AS tx_count,
            COALESCE(x.amount_cents, 0) AS amount_cents
       FROM categories c
       LEFT JOIN (
         SELECT category_id, COUNT(*) AS tx_count, SUM(amount_cents) AS amount_cents
           FROM transactions
          WHERE user_id = ?
          GROUP BY category_id
       ) x ON x.category_id = c.id
      WHERE c.user_id = ?
      ORDER BY FIELD(c.type, 'expense', 'income'), c.sort_order ASC, c.id ASC`,
    [userId, userId],
  );
  const [paymentMethods] = await pool.query(
    `SELECT p.id, p.name, p.icon, p.sort_order, p.archived,
            COALESCE(x.tx_count, 0) AS tx_count,
            COALESCE(x.amount_cents, 0) AS amount_cents
       FROM payment_methods p
       LEFT JOIN (
         SELECT payment_method_id, COUNT(*) AS tx_count, SUM(amount_cents) AS amount_cents
           FROM transactions
          WHERE user_id = ? AND payment_method_id IS NOT NULL
          GROUP BY payment_method_id
       ) x ON x.payment_method_id = p.id
      WHERE p.user_id = ?
      ORDER BY p.sort_order ASC, p.id ASC`,
    [userId, userId],
  );

  return {
    categories: categories.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      icon: row.icon,
      color: row.color,
      token: row.token,
      sortOrder: num(row.sort_order),
      archived: Boolean(Number(row.archived)),
      isPreset: Boolean(Number(row.is_preset)),
      isFallback: Boolean(Number(row.is_fallback)),
      txCount: num(row.tx_count),
      amountCents: num(row.amount_cents),
    })),
    paymentMethods: paymentMethods.map((row) => ({
      id: row.id,
      name: row.name,
      icon: row.icon,
      sortOrder: num(row.sort_order),
      archived: Boolean(Number(row.archived)),
      txCount: num(row.tx_count),
      amountCents: num(row.amount_cents),
    })),
  };
}

export async function getUserBackups(id) {
  const userId = str(id, 64);
  const [rows] = await pool.query(
    `SELECT id, backup_format, file_name, range_start, range_end,
            transaction_count, size_bytes, created_at
       FROM backup_records
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 200`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    backupFormat: row.backup_format,
    fileName: row.file_name,
    rangeStart: row.range_start || null,
    rangeEnd: row.range_end || null,
    transactionCount: num(row.transaction_count),
    sizeBytes: num(row.size_bytes),
    createdAt: num(row.created_at),
  }));
}

export async function getUserEvents(id, query = {}) {
  const userId = str(id, 64);
  const { page, pageSize, offset } = parsePagination(query);

  const [[countRow]] = await pool.query(
    'SELECT COUNT(*) AS total FROM analytics_events WHERE user_id = ?',
    [userId],
  );
  const [distributionRows] = await pool.query(
    `SELECT event_name, COUNT(*) AS count
       FROM analytics_events
      WHERE user_id = ?
      GROUP BY event_name
      ORDER BY count DESC`,
    [userId],
  );
  const [rows] = await pool.query(
    `SELECT id, event_name, event_time, duration_ms, click_count, has_note,
            entry_point, is_undo, is_first, event_format, count_range,
            platform, app_version, error_type, error_code, created_at
       FROM analytics_events
      WHERE user_id = ?
      ORDER BY event_time DESC, id DESC
      LIMIT ? OFFSET ?`,
    [userId, pageSize, offset],
  );

  return {
    total: num(countRow?.total),
    page,
    pageSize,
    distribution: distributionRows.map((r) => ({ eventName: r.event_name, count: num(r.count) })),
    items: rows.map(mapEventRow),
  };
}

function mapEventRow(row) {
  return {
    id: row.id,
    eventName: row.event_name,
    eventTime: num(row.event_time),
    durationMs: row.duration_ms === null ? null : num(row.duration_ms),
    clickCount: row.click_count === null ? null : num(row.click_count),
    hasNote: row.has_note === null ? null : Boolean(Number(row.has_note)),
    entryPoint: row.entry_point,
    isUndo: row.is_undo === null ? null : Boolean(Number(row.is_undo)),
    isFirst: row.is_first === null ? null : Boolean(Number(row.is_first)),
    eventFormat: row.event_format,
    countRange: row.count_range,
    platform: row.platform,
    appVersion: row.app_version,
    errorType: row.error_type,
    errorCode: row.error_code,
    createdAt: num(row.created_at),
  };
}

/** 按用户名或用户 ID 精确解析用户（统计页范围筛选） */
export async function resolveUser(keyword) {
  const key = str(keyword, 60);
  if (!key) return null;
  const [rows] = await pool.query(
    'SELECT id, username FROM users WHERE id = ? OR username = ? LIMIT 1',
    [key, key],
  );
  return rows[0] ? { id: rows[0].id, username: rows[0].username } : null;
}

/**
 * 数据总览（PRD A02）。
 * 所有统计只读现有表与视图，口径见 PRD §8。
 */
import { pool } from '../db/pool.js';
import { num, percent } from '../core/money.js';
import {
  todayStr,
  monthRange,
  addDays,
  addMonths,
  inclusiveDays,
  startOfDayMs,
  endOfDayMs,
  formatDate,
  periodOfDate,
  lastPeriods,
} from '../core/date.js';
import { parseDateRange } from '../core/validate.js';

/** 构造趋势序列（按日或按月），无数据的区间补 0 */
function buildRegistrationSeries(rows, fromDate, toDate) {
  const span = inclusiveDays(fromDate, toDate);
  const useDaily = span <= 92;
  const buckets = new Map();

  for (const row of rows) {
    const date = formatDate(Number(row.created_at));
    const key = useDaily ? date : date.slice(0, 7);
    buckets.set(key, (buckets.get(key) || 0) + 1);
  }

  const series = [];
  if (useDaily) {
    let cursor = fromDate;
    let guard = 0;
    while (cursor <= toDate && guard < 400) {
      series.push({ key: cursor, label: cursor.slice(5), count: buckets.get(cursor) || 0 });
      cursor = addDays(cursor, 1);
      guard += 1;
    }
  } else {
    let cursor = periodOfDate(fromDate);
    const endPeriod = periodOfDate(toDate);
    let guard = 0;
    while (cursor <= endPeriod && guard < 60) {
      series.push({ key: cursor, label: cursor, count: buckets.get(cursor) || 0 });
      cursor = addMonths(cursor, 1);
      guard += 1;
    }
  }
  return { granularity: useDaily ? 'day' : 'month', series };
}

export async function getOverview({ from, to }) {
  const today = todayStr();
  const currentMonth = today.slice(0, 7);
  const todayRange = monthRange(currentMonth);

  const range = parseDateRange(from, to);
  const fromDate = range.from || todayRange.start;
  const toDate = range.to || today;
  const startMs = startOfDayMs(fromDate);
  const endMs = endOfDayMs(toDate);

  /* ------------------------------------------------------------ 用户指标 */
  const [[userMetrics]] = await pool.query(
    `SELECT COUNT(*) AS total_users,
            SUM(CASE WHEN created_at BETWEEN ? AND ? THEN 1 ELSE 0 END) AS new_users,
            SUM(CASE WHEN last_login_at BETWEEN ? AND ? THEN 1 ELSE 0 END) AS last_login_users
       FROM users`,
    [startMs, endMs, startMs, endMs],
  );

  /* ------------------------------------------------------------ 交易指标 */
  const [[txMetrics]] = await pool.query(
    `SELECT COUNT(*) AS txn_count,
            COUNT(DISTINCT user_id) AS active_users,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents,
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents
       FROM transactions
      WHERE trans_date BETWEEN ? AND ?`,
    [fromDate, toDate],
  );

  /* ------------------------------------------------------ 数据覆盖提示依据 */
  const [[coverageRaw]] = await pool.query(
    `SELECT COUNT(*) AS total_tx,
            COUNT(DISTINCT t.user_id) AS tx_users,
            SUM(CASE WHEN u.username <> 'demo' THEN 1 ELSE 0 END) AS non_demo_tx
       FROM transactions t
       JOIN users u ON u.id = t.user_id`,
  );
  const totalTx = num(coverageRaw?.total_tx);
  const demoOnly = totalTx > 0 && num(coverageRaw?.non_demo_tx) === 0;

  /* ------------------------------------------------------ 注册趋势（按日/月） */
  const [regRows] = await pool.query(
    'SELECT created_at FROM users WHERE created_at BETWEEN ? AND ? ORDER BY created_at ASC',
    [startMs, endMs],
  );
  const registration = buildRegistrationSeries(regRows, fromDate, toDate);

  /* ------------------------------------------------------ 近 12 个月收支趋势 */
  const periods = lastPeriods(currentMonth, 12);
  const [monthlyRows] = await pool.query(
    `SELECT period,
            COALESCE(SUM(expense_cents), 0) AS expense_cents,
            COALESCE(SUM(income_cents), 0) AS income_cents,
            COALESCE(SUM(balance_cents), 0) AS balance_cents,
            COALESCE(SUM(txn_count), 0) AS txn_count
       FROM v_monthly_summary
      WHERE period BETWEEN ? AND ?
      GROUP BY period
      ORDER BY period ASC`,
    [periods[0], periods[periods.length - 1]],
  );
  const monthlyMap = new Map(monthlyRows.map((r) => [r.period, r]));
  const monthlyTrend = periods.map((period) => {
    const row = monthlyMap.get(period);
    return {
      period,
      expenseCents: num(row?.expense_cents),
      incomeCents: num(row?.income_cents),
      balanceCents: num(row?.balance_cents),
      txnCount: num(row?.txn_count),
    };
  });

  /* ------------------------------------------------------ 分类支出 TOP5 */
  const [topRows] = await pool.query(
    `SELECT t.category_id,
            c.name AS category_name,
            c.icon AS category_icon,
            c.color AS category_color,
            c.token AS category_token,
            SUM(t.amount_cents) AS amount_cents,
            COUNT(*) AS txn_count
       FROM transactions t
       LEFT JOIN categories c
              ON c.id = t.category_id AND c.user_id = t.user_id
      WHERE t.trans_date BETWEEN ? AND ?
        AND t.type = 'expense'
      GROUP BY t.category_id, c.name, c.icon, c.color, c.token
      ORDER BY amount_cents DESC
      LIMIT 5`,
    [fromDate, toDate],
  );
  const expenseTotal = num(txMetrics.expense_cents);
  const topCategories = topRows.map((row) => ({
    categoryId: row.category_id,
    categoryName: row.category_name || `未知分类（${row.category_id}）`,
    categoryIcon: row.category_icon || '',
    categoryColor: row.category_color || '',
    categoryToken: row.category_token || '',
    amountCents: num(row.amount_cents),
    txnCount: num(row.txn_count),
    percent: percent(num(row.amount_cents), expenseTotal),
  }));

  /* ------------------------------------------------------ 最近注册用户 */
  const [recentRows] = await pool.query(
    `SELECT u.id, u.username, u.created_at, u.last_login_at,
            COUNT(t.id) AS tx_count
       FROM users u
       LEFT JOIN transactions t ON t.user_id = u.id
      GROUP BY u.id, u.username, u.created_at, u.last_login_at
      ORDER BY u.created_at DESC
      LIMIT 10`,
  );
  const recentUsers = recentRows.map((row) => ({
    id: row.id,
    username: row.username,
    createdAt: num(row.created_at),
    lastLoginAt: row.last_login_at === null ? null : num(row.last_login_at),
    txCount: num(row.tx_count),
  }));

  /* ------------------------------------------------------ 返回结果 */
  return {
    today,
    range: { from: fromDate, to: toDate },
    metrics: {
      totalUsers: num(userMetrics?.total_users),
      newUsers: num(userMetrics?.new_users),
      lastLoginUsers: num(userMetrics?.last_login_users),
      activeUsers: num(txMetrics.active_users),
      txnCount: num(txMetrics.txn_count),
      expenseCents: num(txMetrics.expense_cents),
      incomeCents: num(txMetrics.income_cents),
      balanceCents: num(txMetrics.income_cents) - num(txMetrics.expense_cents),
    },
    registration,
    monthlyTrend,
    topCategories,
    recentUsers,
    coverage: {
      totalUsers: num(userMetrics?.total_users),
      totalTransactions: totalTx,
      transactionUsers: num(coverageRaw?.tx_users),
      demoOnly,
    },
  };
}

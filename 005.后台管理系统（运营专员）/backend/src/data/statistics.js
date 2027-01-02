/**
 * 收支统计（PRD A05）。
 *
 * 口径与 003 前端 core/stats.js 保持一致：
 *  · 金额全程整数分
 *  · 百分比保留 1 位小数，分母为 0 返回 null（页面显示「—」）
 *  · 环比：未结束月份算到今天，已结束月份算整月；上月同期截止到同一天
 *  · 全平台分类占比由金额重新计算，不汇总各用户百分比
 *
 * 仅执行 SELECT；通过 dateExpr 支持「记账日期 / 创建日期」两种口径切换。
 */
import { pool } from '../db/pool.js';
import { num, percent } from '../core/money.js';
import {
  todayStr,
  monthRange,
  elapsedDays,
  currentRange,
  prevSameRange,
  lastPeriods,
  daysInMonth,
} from '../core/date.js';
import { str, enumParam, normalizePeriod } from '../core/validate.js';
import { resolveUser } from './users.js';

const DATE_EXPR = {
  trans: 't.trans_date',
  created:
    "DATE_FORMAT(DATE_ADD(DATE_ADD('1970-01-01 00:00:00', INTERVAL FLOOR(t.created_at / 1000) SECOND), INTERVAL 8 HOUR), '%Y-%m-%d')",
};

function scopeAnd(userId) {
  return userId ? { sql: ' AND t.user_id = ?', params: [userId] } : { sql: '', params: [] };
}

async function totalsInRange(dateExpr, start, end, userId) {
  const scope = scopeAnd(userId);
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS txn_count,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN 1 ELSE 0 END), 0) AS expense_count,
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN 1 ELSE 0 END), 0) AS income_count,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents
       FROM transactions t
      WHERE ${dateExpr} BETWEEN ? AND ?${scope.sql}`,
    [start, end, ...scope.params],
  );
  return {
    txnCount: num(row?.txn_count),
    expenseCount: num(row?.expense_count),
    incomeCount: num(row?.income_count),
    expenseCents: num(row?.expense_cents),
    incomeCents: num(row?.income_cents),
  };
}

export async function getStatistics(query) {
  const today = todayStr();
  const month = normalizePeriod(query.month, today.slice(0, 7));
  const type = enumParam(query.type, ['expense', 'income'], 'expense');
  const rangeMode = enumParam(query.rangeMode, ['trans', 'created'], 'trans');
  const trendMonths = Number.parseInt(String(query.trendMonths ?? '12'), 10) === 24 ? 24 : 12;
  const dateExpr = DATE_EXPR[rangeMode];

  const userKeyword = str(query.user, 60);
  let user = null;
  if (userKeyword) {
    user = await resolveUser(userKeyword);
    if (!user) {
      const err = new Error('用户不存在');
      err.status = 404;
      err.code = 'USER_NOT_FOUND';
      throw err;
    }
  }
  const userId = user?.id || null;
  const scope = scopeAnd(userId);

  const range = monthRange(month);

  /* ------------------------------------------------------------ 月度概览 */
  const monthTotals = await totalsInRange(dateExpr, range.start, range.end, userId);
  const days = elapsedDays(month, today);
  const dailyAverageCents = days ? Math.round(monthTotals.expenseCents / days) : 0;

  /* ------------------------------------------------------------ 环比 */
  const curRange = currentRange(month, today);
  const prevRange = prevSameRange(month, today);
  let currentTotals = { expenseCents: 0, incomeCents: 0 };
  let previousTotals = { expenseCents: 0, incomeCents: 0 };
  if (!curRange.empty) {
    currentTotals = await totalsInRange(dateExpr, curRange.start, curRange.end, userId);
    previousTotals = await totalsInRange(dateExpr, prevRange.start, prevRange.end, userId);
  }

  const expenseDeltaPct = previousTotals.expenseCents
    ? percent(currentTotals.expenseCents - previousTotals.expenseCents, previousTotals.expenseCents)
    : null;
  const incomeDeltaPct = previousTotals.incomeCents
    ? percent(currentTotals.incomeCents - previousTotals.incomeCents, previousTotals.incomeCents)
    : null;

  /* ------------------------------------------------------------ 月度趋势 */
  const periods = lastPeriods(month, trendMonths);
  const trendStart = `${periods[0]}-01`;
  const [trendRows] = await pool.query(
    `SELECT LEFT(${dateExpr}, 7) AS period,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents,
            COUNT(*) AS txn_count
       FROM transactions t
      WHERE ${dateExpr} BETWEEN ? AND ?${scope.sql}
      GROUP BY period
      ORDER BY period ASC`,
    [trendStart, range.end, ...scope.params],
  );
  const trendMap = new Map(trendRows.map((row) => [row.period, row]));
  const monthlyTrend = periods.map((period) => {
    const row = trendMap.get(period);
    const expenseCents = num(row?.expense_cents);
    const incomeCents = num(row?.income_cents);
    return {
      period,
      expenseCents,
      incomeCents,
      balanceCents: incomeCents - expenseCents,
      txnCount: num(row?.txn_count),
    };
  });

  /* ------------------------------------------------------------ 分类占比 */
  const [categoryRows] = await pool.query(
    `SELECT t.category_id,
            c.name AS category_name,
            c.icon AS category_icon,
            c.color AS category_color,
            c.token AS category_token,
            c.archived AS category_archived,
            SUM(t.amount_cents) AS amount_cents,
            COUNT(*) AS txn_count
       FROM transactions t
       LEFT JOIN categories c
              ON c.id = t.category_id AND c.user_id = t.user_id
      WHERE ${dateExpr} BETWEEN ? AND ?
        AND t.type = ?${scope.sql}
      GROUP BY t.category_id, c.name, c.icon, c.color, c.token, c.archived
      ORDER BY amount_cents DESC, t.category_id ASC`,
    [range.start, range.end, type, ...scope.params],
  );
  const categoryTotalCents = categoryRows.reduce((sum, row) => sum + num(row.amount_cents), 0);
  const categoryShare = {
    type,
    totalCents: categoryTotalCents,
    items: categoryRows.map((row) => ({
      categoryId: row.category_id,
      categoryName: row.category_name || `未知分类（${row.category_id}）`,
      categoryIcon: row.category_icon || '',
      categoryColor: row.category_color || '',
      categoryToken: row.category_token || '',
      categoryArchived: row.category_archived === null ? null : Boolean(Number(row.category_archived)),
      amountCents: num(row.amount_cents),
      txnCount: num(row.txn_count),
      percent: percent(num(row.amount_cents), categoryTotalCents),
    })),
  };

  /* ------------------------------------------------------------ 每日趋势 */
  const [dailyRows] = await pool.query(
    `SELECT ${dateExpr} AS d,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents,
            COUNT(*) AS txn_count
       FROM transactions t
      WHERE ${dateExpr} BETWEEN ? AND ?${scope.sql}
      GROUP BY d
      ORDER BY d ASC`,
    [range.start, range.end, ...scope.params],
  );
  const dailyMap = new Map(dailyRows.map((row) => [row.d, row]));
  const totalDays = daysInMonth(month);
  const dailyTrend = [];
  for (let d = 1; d <= totalDays; d += 1) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const row = dailyMap.get(date);
    dailyTrend.push({
      date,
      day: d,
      expenseCents: num(row?.expense_cents),
      incomeCents: num(row?.income_cents),
      txnCount: num(row?.txn_count),
    });
  }

  /* ------------------------------------------------------ 支付方式分布 */
  const [paymentRows] = await pool.query(
    `SELECT t.payment_method_id,
            COALESCE(pm.name, '未指定') AS payment_name,
            pm.icon AS payment_icon,
            SUM(t.amount_cents) AS amount_cents,
            COUNT(*) AS txn_count
       FROM transactions t
       LEFT JOIN payment_methods pm
              ON pm.id = t.payment_method_id AND pm.user_id = t.user_id
      WHERE ${dateExpr} BETWEEN ? AND ?
        AND t.type = ?${scope.sql}
      GROUP BY t.payment_method_id, pm.name, pm.icon
      ORDER BY amount_cents DESC, t.payment_method_id ASC`,
    [range.start, range.end, type, ...scope.params],
  );
  const paymentTotalCents = paymentRows.reduce((sum, row) => sum + num(row.amount_cents), 0);
  const paymentShare = {
    type,
    totalCents: paymentTotalCents,
    items: paymentRows.map((row) => ({
      paymentMethodId: row.payment_method_id,
      name: row.payment_name,
      icon: row.payment_icon || '',
      amountCents: num(row.amount_cents),
      txnCount: num(row.txn_count),
      percent: percent(num(row.amount_cents), paymentTotalCents),
    })),
  };

  return {
    today,
    scope: {
      userId: userId || null,
      username: user?.username || null,
    },
    month,
    range: { start: range.start, end: range.end },
    type,
    rangeMode,
    rangeModeLabel: rangeMode === 'created' ? '按创建日期' : '按记账日期',
    trendMonths,
    overview: {
      expenseCents: monthTotals.expenseCents,
      incomeCents: monthTotals.incomeCents,
      balanceCents: monthTotals.incomeCents - monthTotals.expenseCents,
      txnCount: monthTotals.txnCount,
      expenseCount: monthTotals.expenseCount,
      incomeCount: monthTotals.incomeCount,
      dailyAverageCents,
      elapsedDays: days,
      currentRange: { start: curRange.start, end: curRange.end },
      prevRange: { period: prevRange.period, start: prevRange.start, end: prevRange.end },
      prevExpenseCents: previousTotals.expenseCents,
      prevIncomeCents: previousTotals.incomeCents,
      expenseDeltaPct,
      incomeDeltaPct,
    },
    monthlyTrend,
    categoryShare,
    dailyTrend,
    paymentShare,
  };
}

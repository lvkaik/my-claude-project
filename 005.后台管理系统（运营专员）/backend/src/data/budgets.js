/**
 * 预算执行（PRD A06），只读 v_budget_progress 与 budgets / transactions。
 */
import { pool } from '../db/pool.js';
import { num, percent } from '../core/money.js';
import { todayStr } from '../core/date.js';
import {
  str,
  enumParam,
  likePattern,
  parsePagination,
  normalizePeriod,
} from '../core/validate.js';

const BUDGET_BASE_FROM = `
  FROM v_budget_progress b
  JOIN users u ON u.id = b.user_id
`;

/** 构建预算列表条件，供列表与导出复用 */
export function buildBudgetQuery(query) {
  const today = todayStr();
  const period = normalizePeriod(query.period, today.slice(0, 7));
  const where = ['b.period = ?'];
  const params = [period];

  const q = str(query.q, 60);
  if (q) {
    where.push('(u.username LIKE ? OR u.id = ?)');
    params.push(likePattern(q), q);
  }

  const budgetType = enumParam(query.budgetType, ['total', 'category'], '');
  if (budgetType === 'total') where.push('b.category_id IS NULL');
  if (budgetType === 'category') where.push('b.category_id IS NOT NULL');

  return {
    period,
    whereSql: `WHERE ${where.join(' AND ')}`,
    params,
    fromSql: BUDGET_BASE_FROM,
    budgetType,
  };
}

function mapBudgetRow(row) {
  return {
    userId: row.user_id,
    username: row.username,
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
  };
}

export async function listBudgets(query) {
  const today = todayStr();
  const base = buildBudgetQuery(query);
  const { page, pageSize, offset } = parsePagination(query);
  const state = enumParam(query.state, ['normal', 'warning', 'over'], '');

  /* ---------------------------------------------------------- 汇总（不随状态筛选变化） */
  const [[summaryRow]] = await pool.query(
    `SELECT COUNT(*) AS item_count,
            COUNT(DISTINCT b.user_id) AS budget_user_count,
            COALESCE(SUM(CASE WHEN b.category_id IS NULL THEN b.budget_cents ELSE 0 END), 0) AS total_budget_cents,
            COALESCE(SUM(CASE WHEN b.category_id IS NULL THEN b.spent_cents ELSE 0 END), 0) AS total_spent_cents,
            COUNT(DISTINCT CASE WHEN b.budget_state = 'over' THEN b.user_id END) AS over_users,
            COUNT(DISTINCT CASE WHEN b.budget_state = 'warning' THEN b.user_id END) AS warning_users
       ${base.fromSql} ${base.whereSql}`,
    base.params,
  );

  /* ---------------------------------------------------------- 有交易但未设置预算的用户数 */
  const noBudgetWhere = ["DATE_FORMAT(t.trans_date, '%Y-%m') = ?"];
  const noBudgetParams = [base.period, base.period];
  const q = str(query.q, 60);
  if (q) {
    noBudgetWhere.push('(u.username LIKE ? OR u.id = ?)');
    noBudgetParams.push(likePattern(q), q);
  }
  const [[noBudgetRow]] = await pool.query(
    `SELECT COUNT(DISTINCT t.user_id) AS count
       FROM transactions t
       JOIN users u ON u.id = t.user_id
      WHERE ${noBudgetWhere.join(' AND ')}
        AND NOT EXISTS (
          SELECT 1 FROM budgets b
           WHERE b.user_id = t.user_id AND b.period = ?
        )`,
    noBudgetParams,
  );

  /* ---------------------------------------------------------- 列表（应用状态筛选） */
  const listWhereSql = base.whereSql + (state ? ' AND b.budget_state = ?' : '');
  const listParams = state ? [...base.params, state] : base.params;

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total ${base.fromSql} ${listWhereSql}`,
    listParams,
  );

  const [rows] = await pool.query(
    `SELECT b.user_id, u.username, b.period, b.category_id, b.category_name,
            b.category_icon, b.category_color, b.category_token,
            b.budget_cents, b.spent_cents, b.remaining_cents, b.percent, b.budget_state
       ${base.fromSql} ${listWhereSql}
      ORDER BY b.percent DESC, (b.category_id IS NULL) DESC, u.username ASC, b.category_id ASC
      LIMIT ? OFFSET ?`,
    [...listParams, pageSize, offset],
  );

  const totalBudgetCents = num(summaryRow?.total_budget_cents);
  const totalSpentCents = num(summaryRow?.total_spent_cents);

  return {
    today,
    period: base.period,
    items: rows.map(mapBudgetRow),
    total: num(countRow?.total),
    page,
    pageSize,
    summary: {
      itemCount: num(summaryRow?.item_count),
      budgetUserCount: num(summaryRow?.budget_user_count),
      totalBudgetCents,
      totalSpentCents,
      overallPercent: percent(totalSpentCents, totalBudgetCents),
      overUsers: num(summaryRow?.over_users),
      warningUsers: num(summaryRow?.warning_users),
      noBudgetTxUsers: num(noBudgetRow?.count),
    },
  };
}

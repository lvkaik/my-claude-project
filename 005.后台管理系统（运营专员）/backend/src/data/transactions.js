/**
 * 账单流水数据访问（只读）。
 * 关联 categories / payment_methods 必须同时带 user_id（PRD D3）。
 */
import { pool } from '../db/pool.js';
import { num } from '../core/money.js';
import {
  str,
  enumParam,
  likePattern,
  parsePagination,
  parseDateRange,
} from '../core/validate.js';

const TX_FROM = `
  FROM transactions t
  JOIN users u ON u.id = t.user_id
  LEFT JOIN categories c
         ON c.id = t.category_id AND c.user_id = t.user_id
  LEFT JOIN payment_methods pm
         ON pm.id = t.payment_method_id AND pm.user_id = t.user_id
`;

const TX_SORT_MAP = {
  transDate: 't.trans_date',
  amount: 't.amount_cents',
  createdAt: 't.created_at',
};

/** 构建账单筛选条件，供列表、详情与导出复用 */
export function buildTxQuery(query) {
  const where = [];
  const params = [];

  const userId = str(query.userId, 64);
  if (userId) {
    where.push('t.user_id = ?');
    params.push(userId);
  }

  const user = str(query.user, 60);
  if (user) {
    where.push('(u.username LIKE ? OR t.user_id = ?)');
    params.push(likePattern(user), user);
  }

  const type = enumParam(query.type, ['expense', 'income'], '');
  if (type) {
    where.push('t.type = ?');
    params.push(type);
  }

  const categoryId = str(query.categoryId, 64);
  if (categoryId) {
    where.push('t.category_id = ?');
    params.push(categoryId);
  }

  const paymentMethodId = str(query.paymentMethodId, 64);
  if (paymentMethodId === 'none') {
    where.push('t.payment_method_id IS NULL');
  } else if (paymentMethodId) {
    where.push('t.payment_method_id = ?');
    params.push(paymentMethodId);
  }

  const dateRange = parseDateRange(query.dateFrom, query.dateTo);
  if (dateRange.from) {
    where.push('t.trans_date >= ?');
    params.push(dateRange.from);
  }
  if (dateRange.to) {
    where.push('t.trans_date <= ?');
    params.push(dateRange.to);
  }

  const minCents = query.amountMinCents;
  if (minCents !== undefined && minCents !== '') {
    const n = Number.parseInt(String(minCents), 10);
    if (Number.isFinite(n) && n >= 0) {
      where.push('t.amount_cents >= ?');
      params.push(n);
    }
  }
  const maxCents = query.amountMaxCents;
  if (maxCents !== undefined && maxCents !== '') {
    const n = Number.parseInt(String(maxCents), 10);
    if (Number.isFinite(n) && n >= 0) {
      where.push('t.amount_cents <= ?');
      params.push(n);
    }
  }

  const note = str(query.note, 100);
  if (note) {
    where.push('t.note LIKE ?');
    params.push(likePattern(note));
  }

  const sortCol = TX_SORT_MAP[query.sortBy] || TX_SORT_MAP.transDate;
  const sortDir = query.sortDir === 'asc' ? 'ASC' : 'DESC';

  return {
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
    params,
    orderSql: `ORDER BY ${sortCol} ${sortDir}, t.created_at DESC, t.id ASC`,
    fromSql: TX_FROM,
  };
}

function mapTxRow(row, { includeUsername = true } = {}) {
  const item = {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amountCents: num(row.amount_cents),
    categoryId: row.category_id,
    categoryName: row.category_name || `未知分类（${row.category_id}）`,
    categoryIcon: row.category_icon || '',
    categoryColor: row.category_color || '',
    categoryToken: row.category_token || '',
    categoryArchived: row.category_archived === null || row.category_archived === undefined
      ? null
      : Boolean(Number(row.category_archived)),
    transDate: row.trans_date,
    paymentMethodId: row.payment_method_id,
    paymentMethodName: row.payment_method_id
      ? (row.payment_method_name || `未知支付方式（${row.payment_method_id}）`)
      : '未指定',
    paymentMethodIcon: row.payment_method_icon || '',
    note: row.note || '',
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
  };
  if (includeUsername) item.username = row.username;
  return item;
}

export async function listTransactions(query) {
  const { whereSql, params, orderSql, fromSql } = buildTxQuery(query);
  const { page, pageSize, offset } = parsePagination(query);

  const [[summaryRow]] = await pool.query(
    `SELECT COUNT(*) AS tx_count,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents
       ${fromSql} ${whereSql}`,
    params,
  );

  const [rows] = await pool.query(
    `SELECT t.id, t.user_id, u.username, t.type, t.amount_cents,
            t.category_id, c.name AS category_name, c.icon AS category_icon,
            c.color AS category_color, c.token AS category_token, c.archived AS category_archived,
            t.trans_date, t.payment_method_id,
            pm.name AS payment_method_name, pm.icon AS payment_method_icon,
            t.note, t.created_at, t.updated_at
       ${fromSql} ${whereSql} ${orderSql}
      LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  const expenseCents = num(summaryRow?.expense_cents);
  const incomeCents = num(summaryRow?.income_cents);

  return {
    items: rows.map((row) => mapTxRow(row)),
    total: num(summaryRow?.tx_count),
    page,
    pageSize,
    summary: {
      txCount: num(summaryRow?.tx_count),
      expenseCents,
      incomeCents,
      balanceCents: incomeCents - expenseCents,
    },
  };
}

export async function getTransactionById(id) {
  const txId = str(id, 64);
  const [rows] = await pool.query(
    `SELECT t.id, t.user_id, u.username, t.type, t.amount_cents,
            t.category_id, c.name AS category_name, c.icon AS category_icon,
            c.color AS category_color, c.token AS category_token, c.archived AS category_archived,
            t.trans_date, t.payment_method_id,
            pm.name AS payment_method_name, pm.icon AS payment_method_icon,
            t.note, t.created_at, t.updated_at
       ${TX_FROM}
      WHERE t.id = ?
      LIMIT 1`,
    [txId],
  );
  return rows[0] ? mapTxRow(rows[0]) : null;
}

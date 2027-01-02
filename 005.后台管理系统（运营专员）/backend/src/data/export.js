/**
 * CSV 导出数据准备（PRD A08）。
 * 严格对应当前筛选条件，最多 maxRows 行，不含任何凭证字段；
 * 账单备注默认不导出，仅在管理员显式勾选 includeNote=1 时包含。
 */
import { pool } from '../db/pool.js';
import { num, centsToYuan } from '../core/money.js';
import { formatDateTime } from '../core/date.js';
import { str, enumParam } from '../core/validate.js';
import { buildUserQuery } from './users.js';
import { buildTxQuery } from './transactions.js';
import { buildBudgetQuery } from './budgets.js';
import { getStatistics } from './statistics.js';

function limitError() {
  const err = new Error('导出结果超过 10,000 行上限，请缩小筛选范围后再试');
  err.status = 400;
  err.code = 'EXPORT_LIMIT_EXCEEDED';
  return err;
}

const STATE_LABEL = { normal: '进度正常', warning: '接近超支', over: '已超支' };

async function exportUsers(query, maxRows) {
  const { whereSql, params, orderSql, fromSql } = buildUserQuery(query);
  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.created_at, u.last_login_at, u.lock_enabled,
            COALESCE(t.tx_count, 0) AS tx_count,
            COALESCE(t.expense_cents, 0) AS expense_cents,
            COALESCE(t.income_cents, 0) AS income_cents,
            t.last_tx_date
       ${fromSql} ${whereSql} ${orderSql}
      LIMIT ?`,
    [...params, maxRows + 1],
  );
  if (rows.length > maxRows) throw limitError();
  return {
    headers: ['用户ID', '用户名', '注册时间', '最后登录时间', '登录保护状态', '交易笔数', '累计支出(元)', '累计收入(元)', '最近记账日期'],
    rows: rows.map((r) => [
      r.id,
      r.username,
      formatDateTime(r.created_at),
      r.last_login_at ? formatDateTime(r.last_login_at) : '',
      Number(r.lock_enabled) ? '开启' : '未开启',
      num(r.tx_count),
      centsToYuan(r.expense_cents),
      centsToYuan(r.income_cents),
      r.last_tx_date || '',
    ]),
  };
}

async function exportTransactions(query, maxRows) {
  const { whereSql, params, orderSql, fromSql } = buildTxQuery(query);
  const includeNote = query.includeNote === '1';
  const [rows] = await pool.query(
    `SELECT t.id, u.username, t.type, t.amount_cents,
            t.category_id, c.name AS category_name,
            t.trans_date, t.payment_method_id, pm.name AS payment_method_name,
            t.note, t.created_at
       ${fromSql} ${whereSql} ${orderSql}
      LIMIT ?`,
    [...params, maxRows + 1],
  );
  if (rows.length > maxRows) throw limitError();

  const headers = ['交易ID', '用户名', '类型', '金额(元)', '分类', '记账日期', '支付方式'];
  if (includeNote) headers.push('备注');
  headers.push('创建时间');

  const dataRows = rows.map((r) => {
    const line = [
      r.id,
      r.username,
      r.type === 'expense' ? '支出' : '收入',
      centsToYuan(r.amount_cents),
      r.category_name || `未知分类（${r.category_id}）`,
      r.trans_date,
      r.payment_method_id ? (r.payment_method_name || '未指定') : '未指定',
    ];
    if (includeNote) line.push(r.note || '');
    line.push(formatDateTime(r.created_at));
    return line;
  });

  return { headers, rows: dataRows };
}

async function exportCategories(query, maxRows) {
  const stats = await getStatistics(query);
  const items = stats.categoryShare.items;
  if (items.length > maxRows) throw limitError();
  const typeLabel = stats.type === 'expense' ? '支出' : '收入';
  return {
    headers: ['月份', '类型', '分类ID', '分类名称', '金额(元)', '笔数', '占比(%)'],
    rows: items.map((item) => [
      stats.month,
      typeLabel,
      item.categoryId,
      item.categoryName,
      centsToYuan(item.amountCents),
      item.txnCount,
      item.percent === null ? '' : item.percent,
    ]),
  };
}

async function exportBudgets(query, maxRows) {
  const base = buildBudgetQuery(query);
  const state = enumParam(query.state, ['normal', 'warning', 'over'], '');
  const whereSql = base.whereSql + (state ? ' AND b.budget_state = ?' : '');
  const params = state ? [...base.params, state] : base.params;

  const [rows] = await pool.query(
    `SELECT b.period, u.username, b.category_id, b.category_name,
            b.budget_cents, b.spent_cents, b.remaining_cents, b.percent, b.budget_state
       ${base.fromSql} ${whereSql}
      ORDER BY b.percent DESC, (b.category_id IS NULL) DESC, u.username ASC, b.category_id ASC
      LIMIT ?`,
    [...params, maxRows + 1],
  );
  if (rows.length > maxRows) throw limitError();

  return {
    headers: ['月份', '用户名', '预算项', '预算金额(元)', '已花费(元)', '剩余(元)', '执行百分比(%)', '状态'],
    rows: rows.map((r) => [
      r.period,
      r.username,
      r.category_id ? (r.category_name || '未知分类') : '月度总预算',
      centsToYuan(r.budget_cents),
      centsToYuan(r.spent_cents),
      centsToYuan(r.remaining_cents),
      r.percent === null ? '' : Number(r.percent),
      STATE_LABEL[r.budget_state] || r.budget_state,
    ]),
  };
}

export async function buildExport(dataset, query, maxRows) {
  const key = str(dataset, 20);
  switch (key) {
    case 'users':
      return { key, ...(await exportUsers(query, maxRows)) };
    case 'transactions':
      return { key, ...(await exportTransactions(query, maxRows)) };
    case 'categories':
      return { key, ...(await exportCategories(query, maxRows)) };
    case 'budgets':
      return { key, ...(await exportBudgets(query, maxRows)) };
    default: {
      const err = new Error('不支持的导出数据集');
      err.status = 400;
      err.code = 'INVALID_DATASET';
      throw err;
    }
  }
}

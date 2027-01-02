/**
 * 基础字典（只读）：分类、支付方式与平台维度概览。
 * 不新增表，全部读取现有 categories / payment_methods / transactions。
 */
import { pool } from '../db/pool.js';
import { num, percent } from '../core/money.js';
import { todayStr } from '../core/date.js';

/** 筛选下拉用：按 id 去重后的分类与支付方式 */
export async function getLookups() {
  const [categories] = await pool.query(
    `SELECT id, name, type, icon, color, token, archived, is_preset, is_fallback,
            MIN(sort_order) AS sort_order
       FROM categories
      GROUP BY id, name, type, icon, color, token, archived, is_preset, is_fallback
      ORDER BY FIELD(type, 'expense', 'income'), sort_order, id`,
  );
  const [paymentMethods] = await pool.query(
    `SELECT id, name, icon, archived, MIN(sort_order) AS sort_order
       FROM payment_methods
      GROUP BY id, name, icon, archived
      ORDER BY sort_order, id`,
  );

  return {
    today: todayStr(),
    categories: categories.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      icon: row.icon,
      color: row.color,
      token: row.token,
      archived: Boolean(Number(row.archived)),
      isPreset: Boolean(Number(row.is_preset)),
      isFallback: Boolean(Number(row.is_fallback)),
      sortOrder: num(row.sort_order),
    })),
    paymentMethods: paymentMethods.map((row) => ({
      id: row.id,
      name: row.name,
      icon: row.icon,
      archived: Boolean(Number(row.archived)),
      sortOrder: num(row.sort_order),
    })),
  };
}

/** 平台分类概览：按分类聚合使用人数、停用人数、使用笔数与金额 */
export async function getCategoryDictionary() {
  const [rows] = await pool.query(
    `SELECT c.id, c.name, c.type, c.icon, c.color, c.token,
            MAX(c.is_preset) AS is_preset,
            MAX(c.is_fallback) AS is_fallback,
            IFNULL(MAX(c.sort_order), 0) AS sort_order,
            COUNT(DISTINCT c.user_id) AS user_count,
            SUM(CASE WHEN c.archived = 1 THEN 1 ELSE 0 END) AS archived_users,
            COALESCE(SUM(x.txn_count), 0) AS txn_count,
            COALESCE(SUM(x.amount_cents), 0) AS amount_cents
       FROM categories c
       LEFT JOIN (
         SELECT user_id, category_id, COUNT(*) AS txn_count, SUM(amount_cents) AS amount_cents
           FROM transactions
          GROUP BY user_id, category_id
       ) x ON x.user_id = c.user_id AND x.category_id = c.id
      GROUP BY c.id, c.name, c.type, c.icon, c.color, c.token
      ORDER BY FIELD(c.type, 'expense', 'income'), sort_order, c.id`,
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    token: row.token,
    isPreset: Boolean(Number(row.is_preset)),
    isFallback: Boolean(Number(row.is_fallback)),
    sortOrder: num(row.sort_order),
    userCount: num(row.user_count),
    archivedUsers: num(row.archived_users),
    txnCount: num(row.txn_count),
    amountCents: num(row.amount_cents),
  }));
}

export async function getPaymentDictionary() {
  const [rows] = await pool.query(
    `SELECT p.id, p.name, p.icon,
            IFNULL(MAX(p.sort_order), 0) AS sort_order,
            COUNT(DISTINCT p.user_id) AS user_count,
            SUM(CASE WHEN p.archived = 1 THEN 1 ELSE 0 END) AS archived_users,
            COALESCE(SUM(x.txn_count), 0) AS txn_count,
            COALESCE(SUM(x.amount_cents), 0) AS amount_cents
       FROM payment_methods p
       LEFT JOIN (
         SELECT user_id, payment_method_id, COUNT(*) AS txn_count, SUM(amount_cents) AS amount_cents
           FROM transactions
          WHERE payment_method_id IS NOT NULL
          GROUP BY user_id, payment_method_id
       ) x ON x.user_id = p.user_id AND x.payment_method_id = p.id
      GROUP BY p.id, p.name, p.icon
      ORDER BY sort_order, p.id`,
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    icon: row.icon,
    sortOrder: num(row.sort_order),
    userCount: num(row.user_count),
    archivedUsers: num(row.archived_users),
    txnCount: num(row.txn_count),
    amountCents: num(row.amount_cents),
  }));
}

export async function getDictionary() {
  const [categories, paymentMethods] = await Promise.all([
    getCategoryDictionary(),
    getPaymentDictionary(),
  ]);
  const categoryTotal = categories.reduce((sum, c) => sum + c.amountCents, 0);
  return {
    categories: categories.map((c) => ({ ...c, percent: percent(c.amountCents, categoryTotal) })),
    paymentMethods,
  };
}

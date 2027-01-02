/**
 * 用户管理路由（PRD A03）。
 */
import { Router } from 'express';
import {
  listUsers,
  getUserDetail,
  getUserMonthly,
  getUserBudgets,
  getUserCategories,
  getUserBackups,
  getUserEvents,
} from '../data/users.js';
import { listTransactions } from '../data/transactions.js';

const router = Router();

router.get('/users', async (req, res) => {
  const data = await listUsers(req.query);
  res.json(data);
});

router.get('/users/:id', async (req, res) => {
  const data = await getUserDetail(req.params.id);
  if (!data) {
    return res.status(404).json({ error: '用户不存在', code: 'USER_NOT_FOUND' });
  }
  return res.json(data);
});

router.get('/users/:id/monthly', async (req, res) => {
  const data = await getUserMonthly(req.params.id);
  res.json({ items: data });
});

router.get('/users/:id/budgets', async (req, res) => {
  const data = await getUserBudgets(req.params.id);
  res.json({ items: data });
});

router.get('/users/:id/categories', async (req, res) => {
  const data = await getUserCategories(req.params.id);
  res.json(data);
});

router.get('/users/:id/backups', async (req, res) => {
  const data = await getUserBackups(req.params.id);
  res.json({ items: data });
});

router.get('/users/:id/events', async (req, res) => {
  const data = await getUserEvents(req.params.id, req.query);
  res.json(data);
});

/** 用户详情里的账单明细页签：复用 A04 列表能力，强制限定 user_id */
router.get('/users/:id/transactions', async (req, res) => {
  const data = await listTransactions({ ...req.query, userId: req.params.id });
  res.json(data);
});

export default router;

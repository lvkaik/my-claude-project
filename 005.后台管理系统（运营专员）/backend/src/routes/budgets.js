/**
 * 预算执行路由（PRD A06）。
 */
import { Router } from 'express';
import { listBudgets } from '../data/budgets.js';

const router = Router();

router.get('/budgets', async (req, res) => {
  const data = await listBudgets(req.query);
  res.json(data);
});

export default router;

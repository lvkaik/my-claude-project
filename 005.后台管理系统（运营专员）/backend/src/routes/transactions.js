/**
 * 账单流水路由（PRD A04）。
 */
import { Router } from 'express';
import { listTransactions, getTransactionById } from '../data/transactions.js';

const router = Router();

router.get('/transactions', async (req, res) => {
  const data = await listTransactions(req.query);
  res.json(data);
});

router.get('/transactions/:id', async (req, res) => {
  const data = await getTransactionById(req.params.id);
  if (!data) {
    return res.status(404).json({ error: '账单不存在', code: 'TRANSACTION_NOT_FOUND' });
  }
  return res.json(data);
});

export default router;

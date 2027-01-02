/**
 * 数据总览、筛选字典与平台字典路由。
 */
import { Router } from 'express';
import { getOverview } from '../data/overview.js';
import { getLookups, getDictionary } from '../data/lookups.js';

const router = Router();

router.get('/overview', async (req, res) => {
  const data = await getOverview(req.query);
  res.json(data);
});

router.get('/lookups', async (req, res) => {
  const data = await getLookups();
  res.json(data);
});

router.get('/dictionary', async (req, res) => {
  const data = await getDictionary();
  res.json(data);
});

export default router;

/**
 * 数据运营路由（PRD A07）：备份记录与匿名埋点。
 */
import { Router } from 'express';
import { listBackups, listEvents } from '../data/data-ops.js';

const router = Router();

router.get('/data/backups', async (req, res) => {
  const data = await listBackups(req.query);
  res.json(data);
});

router.get('/data/events', async (req, res) => {
  const data = await listEvents(req.query);
  res.json(data);
});

export default router;

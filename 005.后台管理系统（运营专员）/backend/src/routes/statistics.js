/**
 * 收支统计路由（PRD A05）。
 */
import { Router } from 'express';
import { getStatistics } from '../data/statistics.js';

const router = Router();

router.get('/statistics', async (req, res) => {
  try {
    const data = await getStatistics(req.query);
    res.json(data);
  } catch (err) {
    if (err?.status === 404) {
      return res.status(404).json({ error: err.message, code: err.code || 'USER_NOT_FOUND' });
    }
    throw err;
  }
  return undefined;
});

export default router;

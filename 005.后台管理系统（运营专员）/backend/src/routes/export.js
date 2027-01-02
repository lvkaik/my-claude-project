/**
 * CSV 导出路由（PRD A08）。
 * 仅 admin 角色可用；viewer 直接请求返回 403。
 */
import { Router } from 'express';
import { config } from '../config.js';
import { requireRole } from '../middleware/session.js';
import { createRateLimiter } from '../middleware/rate-limit.js';
import { toCsv } from '../core/csv.js';
import { compactStamp } from '../core/date.js';
import { buildExport } from '../data/export.js';

const router = Router();
const allowExport = createRateLimiter({ windowMs: 60 * 1000, max: config.export.perMinute });

export function describeFilters(query) {
  const keys = ['q', 'user', 'userId', 'type', 'categoryId', 'paymentMethodId',
    'dateFrom', 'dateTo', 'month', 'period', 'state', 'budgetType', 'format', 'from', 'to'];
  const out = {};
  for (const key of keys) {
    if (query[key] !== undefined && query[key] !== '') out[key] = String(query[key]).slice(0, 60);
  }
  return out;
}

router.get('/export', requireRole('admin'), async (req, res) => {
  const dataset = String(req.query.dataset || '');
  const admin = req.admin.username;
  if (!allowExport(admin)) {
    return res.status(429).json({ error: '导出过于频繁，请稍后再试', code: 'EXPORT_RATE_LIMITED' });
  }

  const data = await buildExport(dataset, req.query, config.export.maxRows);
  const csv = toCsv(data.headers, data.rows);
  const fileName = `jz_export_${data.key}_${compactStamp()}.csv`;

  console.log(`[export] admin=${admin} dataset=${data.key} rows=${data.rows.length} filters=${JSON.stringify(describeFilters(req.query))}`);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.send(csv);
});

export default router;

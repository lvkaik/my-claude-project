/**
 * 数据运营（PRD A07）：备份记录与匿名埋点，全部只读现有表。
 * analytics_events 本身不含任何金额、备注、分类名称等财务字段（PRD §9.3）。
 */
import { pool } from '../db/pool.js';
import { num, percent } from '../core/money.js';
import {
  todayStr,
  startOfDayMs,
  endOfDayMs,
  addDays,
  inclusiveDays,
} from '../core/date.js';
import {
  str,
  enumParam,
  likePattern,
  parsePagination,
  parseDateRange,
} from '../core/validate.js';

const EVENT_NAMES = [
  'app_launch',
  'record_open',
  'record_saved',
  'record_edited',
  'record_deleted',
  'budget_set',
  'report_viewed',
  'backup_exported',
  'error',
];

const EVENT_DAY_EXPR =
  "DATE_FORMAT(DATE_ADD(DATE_ADD('1970-01-01 00:00:00', INTERVAL FLOOR(e.event_time / 1000) SECOND), INTERVAL 8 HOUR), '%Y-%m-%d')";

/* ====================================================================== 备份记录 */

export async function listBackups(query) {
  const where = [];
  const params = [];

  const q = str(query.q, 60);
  if (q) {
    where.push('(u.username LIKE ? OR u.id = ?)');
    params.push(likePattern(q), q);
  }

  const format = enumParam(query.format, ['json', 'csv'], '');
  if (format) {
    where.push('b.backup_format = ?');
    params.push(format);
  }

  const range = parseDateRange(query.from, query.to);
  if (range.from) {
    where.push('b.created_at >= ?');
    params.push(startOfDayMs(range.from));
  }
  if (range.to) {
    where.push('b.created_at <= ?');
    params.push(endOfDayMs(range.to));
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const fromSql = 'FROM backup_records b JOIN users u ON u.id = b.user_id';
  const { page, pageSize, offset } = parsePagination(query);

  const [[summaryRow]] = await pool.query(
    `SELECT COUNT(*) AS export_count,
            COUNT(DISTINCT b.user_id) AS exporter_count,
            COALESCE(SUM(b.transaction_count), 0) AS total_transactions,
            MAX(b.created_at) AS last_export_at
       ${fromSql} ${whereSql}`,
    params,
  );

  const [rows] = await pool.query(
    `SELECT b.id, b.user_id, u.username, b.backup_format, b.file_name,
            b.range_start, b.range_end, b.transaction_count, b.size_bytes, b.created_at
       ${fromSql} ${whereSql}
      ORDER BY b.created_at DESC, b.id ASC
      LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  /* 备份执行率：近 30 天内导出过的用户 ÷ 注册用户总数（不受当前筛选影响） */
  const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const [[totalUserRow]] = await pool.query('SELECT COUNT(*) AS count FROM users');
  const [[recentRow]] = await pool.query(
    'SELECT COUNT(DISTINCT user_id) AS count FROM backup_records WHERE created_at >= ?',
    [since],
  );
  const totalUsers = num(totalUserRow?.count);

  return {
    today: todayStr(),
    items: rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      username: row.username,
      backupFormat: row.backup_format,
      fileName: row.file_name,
      rangeStart: row.range_start || null,
      rangeEnd: row.range_end || null,
      transactionCount: num(row.transaction_count),
      sizeBytes: num(row.size_bytes),
      createdAt: num(row.created_at),
    })),
    total: num(summaryRow?.export_count),
    page,
    pageSize,
    summary: {
      exportCount: num(summaryRow?.export_count),
      exporterCount: num(summaryRow?.exporter_count),
      totalTransactions: num(summaryRow?.total_transactions),
      lastExportAt: summaryRow?.last_export_at === null || summaryRow?.last_export_at === undefined
        ? null
        : num(summaryRow.last_export_at),
      backupRatePct: totalUsers ? percent(num(recentRow?.count), totalUsers) : null,
      recentExporterUsers: num(recentRow?.count),
      totalUsers,
    },
  };
}

/* ====================================================================== 匿名埋点 */

function buildEventWhere(query) {
  const where = [];
  const params = [];

  const q = str(query.q, 60);
  if (q) {
    where.push('(u.username LIKE ? OR e.user_id = ?)');
    params.push(likePattern(q), q);
  }

  const eventName = enumParam(query.eventName, EVENT_NAMES, '');
  if (eventName) {
    where.push('e.event_name = ?');
    params.push(eventName);
  }

  const platform = str(query.platform, 16);
  if (platform) {
    where.push('e.platform = ?');
    params.push(platform);
  }

  const appVersion = str(query.appVersion, 16);
  if (appVersion) {
    where.push('e.app_version = ?');
    params.push(appVersion);
  }

  const range = parseDateRange(query.from, query.to);
  if (range.from) {
    where.push('e.event_time >= ?');
    params.push(startOfDayMs(range.from));
  }
  if (range.to) {
    where.push('e.event_time <= ?');
    params.push(endOfDayMs(range.to));
  }

  return {
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
    params,
    range,
  };
}

export async function listEvents(query) {
  const today = todayStr();
  const { whereSql, params, range } = buildEventWhere(query);
  const fromSql = 'FROM analytics_events e LEFT JOIN users u ON u.id = e.user_id';
  const { page, pageSize, offset } = parsePagination(query);

  const [distributionRows] = await pool.query(
    `SELECT e.event_name, COUNT(*) AS count ${fromSql} ${whereSql}
      GROUP BY e.event_name ORDER BY count DESC, e.event_name ASC`,
    params,
  );

  const [trendRows] = await pool.query(
    `SELECT ${EVENT_DAY_EXPR} AS day, COUNT(*) AS count
       ${fromSql} ${whereSql}
      GROUP BY day ORDER BY day ASC`,
    params,
  );

  const [[qualityRow]] = await pool.query(
    `SELECT COALESCE(SUM(e.event_name = 'record_open'), 0) AS open_count,
            COALESCE(SUM(e.event_name = 'record_saved'), 0) AS saved_count,
            AVG(CASE WHEN e.event_name = 'record_saved' THEN e.duration_ms END) AS avg_duration_ms,
            AVG(CASE WHEN e.event_name = 'record_saved' THEN e.click_count END) AS avg_click_count,
            COALESCE(SUM(e.event_name = 'record_deleted'), 0) AS deleted_count,
            COALESCE(SUM(e.event_name = 'record_deleted' AND e.is_undo = 1), 0) AS undo_count
       ${fromSql} ${whereSql}`,
    params,
  );

  const errorWhere = whereSql ? `${whereSql} AND e.event_name = 'error'` : "WHERE e.event_name = 'error'";
  const [errorRows] = await pool.query(
    `SELECT e.error_type, e.error_code, COUNT(*) AS count
       ${fromSql} ${errorWhere}
      GROUP BY e.error_type, e.error_code
      ORDER BY count DESC
      LIMIT 50`,
    params,
  );

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total ${fromSql} ${whereSql}`,
    params,
  );

  const [eventRows] = await pool.query(
    `SELECT e.id, e.user_id, u.username, e.event_name, e.event_time, e.duration_ms,
            e.click_count, e.has_note, e.entry_point, e.is_undo, e.is_first,
            e.event_format, e.count_range, e.platform, e.app_version,
            e.error_type, e.error_code, e.created_at
       ${fromSql} ${whereSql}
      ORDER BY e.event_time DESC, e.id DESC
      LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  /* 趋势补零：有日期范围且跨度不超过一年时，逐日补齐 */
  let trend = trendRows.map((row) => ({ date: row.day, count: num(row.count) }));
  if (range.from) {
    const start = range.from;
    const end = range.to || today;
    if (inclusiveDays(start, end) <= 366) {
      const map = new Map(trend.map((t) => [t.date, t.count]));
      const filled = [];
      let cursor = start;
      while (cursor <= end) {
        filled.push({ date: cursor, count: map.get(cursor) || 0 });
        cursor = addDays(cursor, 1);
      }
      trend = filled;
    }
  }

  const openCount = num(qualityRow?.open_count);
  const savedCount = num(qualityRow?.saved_count);
  const deletedCount = num(qualityRow?.deleted_count);
  const undoCount = num(qualityRow?.undo_count);

  return {
    today,
    items: eventRows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      username: row.username || '',
      eventName: row.event_name,
      eventTime: num(row.event_time),
      durationMs: row.duration_ms === null ? null : num(row.duration_ms),
      clickCount: row.click_count === null ? null : num(row.click_count),
      hasNote: row.has_note === null ? null : Boolean(Number(row.has_note)),
      entryPoint: row.entry_point,
      isUndo: row.is_undo === null ? null : Boolean(Number(row.is_undo)),
      isFirst: row.is_first === null ? null : Boolean(Number(row.is_first)),
      eventFormat: row.event_format,
      countRange: row.count_range,
      platform: row.platform,
      appVersion: row.app_version,
      errorType: row.error_type,
      errorCode: row.error_code,
      createdAt: num(row.created_at),
    })),
    total: num(countRow?.total),
    page,
    pageSize,
    distribution: distributionRows.map((row) => ({
      eventName: row.event_name,
      count: num(row.count),
    })),
    trend,
    quality: {
      openCount,
      savedCount,
      saveRatePct: openCount ? percent(savedCount, openCount) : null,
      avgDurationMs: qualityRow?.avg_duration_ms === null || qualityRow?.avg_duration_ms === undefined
        ? null
        : Math.round(Number(qualityRow.avg_duration_ms)),
      avgClickCount: qualityRow?.avg_click_count === null || qualityRow?.avg_click_count === undefined
        ? null
        : Math.round(Number(qualityRow.avg_click_count) * 10) / 10,
      deletedCount,
      undoCount,
      undoRatePct: deletedCount ? percent(undoCount, deletedCount) : null,
    },
    errors: errorRows.map((row) => ({
      errorType: row.error_type || '未知',
      errorCode: row.error_code || '',
      count: num(row.count),
    })),
    range,
  };
}

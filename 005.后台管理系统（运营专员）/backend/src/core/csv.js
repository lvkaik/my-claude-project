/**
 * CSV 生成（纯函数）。
 * 输出带 UTF-8 BOM，确保 Excel / WPS 直接打开中文不乱码（PRD FR-A08.3）。
 */

export function csvCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

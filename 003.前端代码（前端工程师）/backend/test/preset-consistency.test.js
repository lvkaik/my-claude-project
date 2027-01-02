/**
 * 预设目录一致性测试。
 *
 * 预设分类/支付方式在仓库里有三份拷贝（后端 JS、004 的 seed SQL、前端 mock.js）。
 * 这里把后端这份和数据库里实际的预设行逐字段比对——把「重复定义」
 * 变成「有测试兜住的约定」，而不是靠人肉同步。
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { pool, closePool } from '../src/db/pool.js';
import { PRESET_CATEGORIES, PRESET_PAYMENT_METHODS } from '../src/data/preset-catalog.js';

after(() => closePool());

test('数据库里的预设分类与后端目录逐字段一致', async () => {
  const [rows] = await pool.query(
    `SELECT \`user_id\`, \`id\`, \`name\`, \`type\`, \`icon\`, \`color\`, \`token\`,
            \`sort_order\`, \`is_fallback\`
       FROM \`categories\`
      WHERE \`is_preset\` = 1
      ORDER BY \`user_id\`, FIELD(\`type\`, 'expense', 'income'), \`sort_order\`, \`id\``,
  );

  assert.ok(rows.length > 0, '数据库里应该已经有预设分类（先跑 npm run db:install）');

  // 按用户分组：每个拥有预设分类的用户都应与目录一致
  const byUser = new Map();
  for (const row of rows) {
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
    byUser.get(row.user_id).push(row);
  }

  for (const [userId, group] of byUser) {
    assert.equal(group.length, PRESET_CATEGORIES.length, `用户 ${userId} 的预设分类数量对不上`);

    group.forEach((row, index) => {
      const expected = PRESET_CATEGORIES[index];
      assert.equal(row.id, expected.id, `第 ${index} 项的 id 对不上`);
      assert.equal(row.name, expected.name, `${expected.id} 的 name 对不上`);
      assert.equal(row.type, expected.type, `${expected.id} 的 type 对不上`);
      assert.equal(row.icon, expected.icon, `${expected.id} 的 icon 对不上`);
      assert.equal(row.color, expected.color, `${expected.id} 的 color 对不上`);
      assert.equal(row.token, expected.token, `${expected.id} 的 token 对不上`);
      assert.equal(row.sort_order, expected.sortOrder, `${expected.id} 的 sort_order 对不上`);
      assert.equal(
        Boolean(row.is_fallback),
        Boolean(expected.isFallback),
        `${expected.id} 的 is_fallback 对不上`,
      );
    });
  }
});

test('数据库里的预设支付方式与后端目录逐字段一致', async () => {
  const [rows] = await pool.query(
    `SELECT \`user_id\`, \`id\`, \`name\`, \`icon\`, \`sort_order\`
       FROM \`payment_methods\`
      ORDER BY \`user_id\`, \`sort_order\`, \`id\``,
  );

  assert.ok(rows.length > 0, '数据库里应该已经有支付方式');

  const byUser = new Map();
  for (const row of rows) {
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
    byUser.get(row.user_id).push(row);
  }

  for (const [userId, group] of byUser) {
    assert.equal(group.length, PRESET_PAYMENT_METHODS.length, `用户 ${userId} 的支付方式数量对不上`);

    group.forEach((row, index) => {
      const expected = PRESET_PAYMENT_METHODS[index];
      assert.equal(row.id, expected.id, `第 ${index} 项的 id 对不上`);
      assert.equal(row.name, expected.name, `${expected.id} 的 name 对不上`);
      assert.equal(row.icon, expected.icon, `${expected.id} 的 icon 对不上`);
      assert.equal(row.sort_order, expected.sortOrder, `${expected.id} 的 sort_order 对不上`);
    });
  }
});

test('预设目录本身是自洽的：ID 唯一、名称合法、颜色合法', () => {
  const ids = new Set();
  for (const c of PRESET_CATEGORIES) {
    assert.ok(!ids.has(c.id), `分类 ID 重复：${c.id}`);
    ids.add(c.id);

    assert.ok(c.name.length >= 1 && c.name.length <= 8, `${c.id} 的名称长度超范围`);
    assert.match(c.color, /^#[0-9A-Fa-f]{6}$/, `${c.id} 的颜色不合法`);
    assert.ok(c.token, `${c.id} 应该有设计令牌键`);
  }

  const pmIds = new Set();
  for (const p of PRESET_PAYMENT_METHODS) {
    assert.ok(!pmIds.has(p.id), `支付方式 ID 重复：${p.id}`);
    pmIds.add(p.id);
    assert.ok(p.name.length >= 1 && p.name.length <= 8, `${p.id} 的名称长度超范围`);
  }
});

/**
 * 预设分类与支付方式目录。
 *
 * ⚠ 这份数据在仓库里有三份拷贝：
 *   1. 本文件（后端给新用户播种用）
 *   2. 004.数据库脚本（数据库管理员DBA）/002_seed.sql（演示账本用）
 *   3. 003.前端代码（前端工程师）/frontend/assets/js/data/mock.js（前端离线数据用）
 *
 * 三份必须一致。test/preset-consistency.test.js 会把本文件与数据库里
 * 演示用户的预设行逐字段比对，跑测试时不一致就会失败——把「重复定义」
 * 变成「有测试兜住的约定」，而不是靠人肉同步。
 *
 * 数据来源：002_seed.sql，与 mock.js 的分类表一一对应。
 * 颜色是 tokens.css 里 --cat-<token> 的十六进制值（PRD §7.2 的唯一真源）。
 */

/** 预设分类：11 个支出 + 5 个收入 */
export const PRESET_CATEGORIES = [
  // —— 支出 ——
  { id: 'exp_food',          name: '餐饮', type: 'expense', icon: '🍜', color: '#FF6B6B', token: 'food',          sortOrder: 1 },
  { id: 'exp_shopping',      name: '购物', type: 'expense', icon: '🛒', color: '#F59E0B', token: 'shopping',      sortOrder: 2 },
  { id: 'exp_transport',     name: '交通', type: 'expense', icon: '🚇', color: '#3B82F6', token: 'transport',     sortOrder: 3 },
  { id: 'exp_housing',       name: '居住', type: 'expense', icon: '🏠', color: '#8B5CF6', token: 'housing',       sortOrder: 4 },
  { id: 'exp_entertainment', name: '娱乐', type: 'expense', icon: '🎮', color: '#EC4899', token: 'entertainment', sortOrder: 5 },
  { id: 'exp_medical',       name: '医疗', type: 'expense', icon: '💊', color: '#14B8A6', token: 'medical',       sortOrder: 6 },
  { id: 'exp_education',     name: '教育', type: 'expense', icon: '📚', color: '#6366F1', token: 'education',     sortOrder: 7 },
  { id: 'exp_social',        name: '人情', type: 'expense', icon: '🎁', color: '#F97316', token: 'social',        sortOrder: 8 },
  { id: 'exp_pet',           name: '宠物', type: 'expense', icon: '🐾', color: '#A16207', token: 'pet',           sortOrder: 9 },
  { id: 'exp_travel',        name: '旅行', type: 'expense', icon: '✈️', color: '#0EA5E9', token: 'travel',        sortOrder: 10 },
  { id: 'exp_other',         name: '其他', type: 'expense', icon: '➕', color: '#64748B', token: 'other',         sortOrder: 11, isFallback: true },

  // —— 收入 ——
  { id: 'inc_salary',        name: '工资', type: 'income',  icon: '💰', color: '#059669', token: 'salary',        sortOrder: 1 },
  { id: 'inc_bonus',         name: '奖金', type: 'income',  icon: '🏆', color: '#EAB308', token: 'bonus',         sortOrder: 2 },
  { id: 'inc_parttime',      name: '兼职', type: 'income',  icon: '💼', color: '#06B6D4', token: 'parttime',      sortOrder: 3 },
  { id: 'inc_investment',    name: '投资', type: 'income',  icon: '📈', color: '#7C3AED', token: 'investment',    sortOrder: 4 },
  { id: 'inc_other',         name: '其他', type: 'income',  icon: '➕', color: '#64748B', token: 'other-income',  sortOrder: 5, isFallback: true },
];

/** 预设支付方式（PRD §7.4，MVP 仅作标签） */
export const PRESET_PAYMENT_METHODS = [
  { id: 'pm_wechat', name: '微信支付', icon: '💬', sortOrder: 1 },
  { id: 'pm_alipay', name: '支付宝',   icon: '💠', sortOrder: 2 },
  { id: 'pm_bank',   name: '银行卡',   icon: '🏦', sortOrder: 3 },
  { id: 'pm_credit', name: '信用卡',   icon: '💳', sortOrder: 4 },
  { id: 'pm_cash',   name: '现金',     icon: '💵', sortOrder: 5 },
];

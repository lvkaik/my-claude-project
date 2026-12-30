import type { Category, PaymentMethod } from '../types'
import { NEUTRAL_COLOR } from '../domain/palette'

/**
 * 预设数据（PRD §6.3.2、§6.7）。
 * 预设分类用固定 ID（exp_food 之类），自定义分类用 c_ + UUID，
 * 这样备份文件在不同设备上导入时，预设分类不会因为 ID 不同而重复。
 *
 * 颜色按调色板固定顺序分配：记账宫格里相邻的分类，色觉障碍用户也能分辨。
 */

interface Preset {
  id: string
  name: string
  icon: string
  color: string
}

const EXPENSE_PRESETS: Preset[] = [
  { id: 'exp_food', name: '餐饮', icon: '🍜', color: '#2a78d6' },
  { id: 'exp_shop', name: '购物', icon: '🛒', color: '#eb6834' },
  { id: 'exp_transport', name: '交通', icon: '🚇', color: '#1baf7a' },
  { id: 'exp_housing', name: '居住', icon: '🏠', color: '#eda100' },
  { id: 'exp_fun', name: '娱乐', icon: '🎮', color: '#e87ba4' },
  { id: 'exp_medical', name: '医疗', icon: '💊', color: '#008300' },
  { id: 'exp_edu', name: '教育', icon: '📚', color: '#4a3aa7' },
  { id: 'exp_gift', name: '人情', icon: '🎁', color: '#e34948' },
  { id: 'exp_pet', name: '宠物', icon: '🐾', color: '#0e8fa6' },
  { id: 'exp_travel', name: '旅行', icon: '✈️', color: '#7f9a1c' },
  { id: 'exp_other', name: '其他', icon: '➕', color: NEUTRAL_COLOR },
]

const INCOME_PRESETS: Preset[] = [
  { id: 'inc_salary', name: '工资', icon: '💰', color: '#1baf7a' },
  { id: 'inc_bonus', name: '奖金', icon: '🏆', color: '#eda100' },
  { id: 'inc_parttime', name: '兼职', icon: '💼', color: '#2a78d6' },
  { id: 'inc_invest', name: '投资', icon: '📈', color: '#4a3aa7' },
  { id: 'inc_other', name: '其他', icon: '➕', color: NEUTRAL_COLOR },
]

export function presetCategories(): Category[] {
  const expense = EXPENSE_PRESETS.map((p, i) => ({
    id: p.id,
    name: p.name,
    type: 'expense' as const,
    icon: p.icon,
    color: p.color,
    order: i,
    archived: false,
    isPreset: true,
    isFallback: p.id === 'exp_other',
  }))
  const income = INCOME_PRESETS.map((p, i) => ({
    id: p.id,
    name: p.name,
    type: 'income' as const,
    icon: p.icon,
    color: p.color,
    order: i,
    archived: false,
    isPreset: true,
    isFallback: p.id === 'inc_other',
  }))
  return [...expense, ...income]
}

export function presetPaymentMethods(): PaymentMethod[] {
  return [
    { id: 'pm_cash', name: '现金', icon: '💵', order: 0, archived: false },
    { id: 'pm_wechat', name: '微信支付', icon: '💬', order: 1, archived: false },
    { id: 'pm_alipay', name: '支付宝', icon: '💙', order: 2, archived: false },
    { id: 'pm_card', name: '银行卡', icon: '💳', order: 3, archived: false },
    { id: 'pm_credit', name: '信用卡', icon: '🧾', order: 4, archived: false },
  ]
}

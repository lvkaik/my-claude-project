import type { Category, Transaction, TxType } from '../src/types'

export function tx(
  input: Partial<Transaction> & {
    id: string
    amount: number
    date: string
    categoryId: string
    type?: TxType
  },
): Transaction {
  return {
    type: 'expense',
    paymentMethodId: null,
    note: '',
    createdAt: 1,
    updatedAt: 1,
    ...input,
  }
}

export function category(input: Partial<Category> & { id: string; name: string }): Category {
  return {
    type: 'expense',
    icon: '🍜',
    color: '#2a78d6',
    order: 0,
    archived: false,
    isPreset: true,
    isFallback: false,
    ...input,
  }
}

export const CATEGORIES: Category[] = [
  category({ id: 'exp_food', name: '餐饮', order: 0 }),
  category({ id: 'exp_shop', name: '购物', order: 1 }),
  category({ id: 'exp_transport', name: '交通', order: 2 }),
  category({ id: 'exp_other', name: '其他', order: 3, isFallback: true }),
  category({ id: 'inc_salary', name: '工资', type: 'income', order: 0 }),
  category({ id: 'inc_other', name: '其他', type: 'income', order: 1, isFallback: true }),
]

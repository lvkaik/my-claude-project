import { create } from 'zustand'

/**
 * 轻提示。刻意做得很克制：保存成功不弹（列表高亮就是反馈，PRD FR-01.11），
 * 只有出错、导入结果这类「不说用户就会误解」的场景才用。
 */

export interface ToastItem {
  id: number
  text: string
  tone: 'default' | 'error'
}

interface ToastState {
  items: ToastItem[]
  show: (text: string, tone?: ToastItem['tone'], durationMs?: number) => void
  dismiss: (id: number) => void
}

let nextId = 1

export const useToasts = create<ToastState>()((set, get) => ({
  items: [],
  show: (text, tone = 'default', durationMs = 2800) => {
    const id = nextId++
    set({ items: [...get().items, { id, text, tone }] })
    window.setTimeout(() => get().dismiss(id), durationMs)
  },
  dismiss: (id) => set({ items: get().items.filter((item) => item.id !== id) }),
}))

export const toast = {
  show: (text: string) => useToasts.getState().show(text),
  error: (text: string) => useToasts.getState().show(text, 'error', 4200),
}

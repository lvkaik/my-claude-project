import { create } from 'zustand'

/**
 * 界面级状态：记账抽屉等全局覆盖层的开关。
 * 「记一笔」是全局入口，任何页面都能唤起（PRD §5.2），所以它的状态不能放在某个页面里。
 */

interface UiState {
  recordOpen: boolean
  /** 编辑已有账单时传入其 ID；为 null 表示记新的一笔 */
  editingId: string | null
  /** 每次打开都会换一个会话号，表单据此重新初始化 */
  session: string
  /** 是从哪个入口打开的（用于本地统计） */
  entry: string
  /** 刚保存的那笔账单 ID，列表据此播放 3 秒高亮（PRD FR-01.10） */
  highlightedId: string | null
  /** 保存后需要跳转到的月份（PRD FR-02.22：修改日期跨月时列表自动跳转） */
  focusPeriod: string | null
  openRecord: (options?: { id?: string | null; entry?: string }) => void
  closeRecord: () => void
  highlight: (id: string) => void
  setFocusPeriod: (period: string | null) => void
}

export const useUi = create<UiState>()((set, get) => ({
  recordOpen: false,
  editingId: null,
  session: 'init',
  entry: 'fab',
  highlightedId: null,
  focusPeriod: null,
  openRecord: (options = {}) =>
    set({
      recordOpen: true,
      editingId: options.id ?? null,
      session: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      entry: options.entry ?? 'fab',
    }),
  closeRecord: () => set({ recordOpen: false, editingId: null }),
  highlight: (id) => {
    set({ highlightedId: id })
    window.setTimeout(() => {
      if (get().highlightedId === id) set({ highlightedId: null })
    }, 3000)
  },
  setFocusPeriod: (period) => set({ focusPeriod: period }),
}))

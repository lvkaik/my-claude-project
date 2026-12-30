import { create } from 'zustand'
import { EMPTY_FILTERS, type Filters } from '../domain/filters'

/**
 * 筛选状态放在全局而不是页面里：切到别的 Tab 再回来，筛选条件依然保留（PRD FR-02.15）。
 */

interface FilterState {
  filters: Filters
  searchOpen: boolean
  setFilters: (patch: Partial<Filters>) => void
  reset: () => void
  setSearchOpen: (open: boolean) => void
}

export const useFilters = create<FilterState>()((set) => ({
  filters: EMPTY_FILTERS,
  searchOpen: false,
  setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),
  reset: () => set({ filters: EMPTY_FILTERS, searchOpen: false }),
  setSearchOpen: (open) => set({ searchOpen: open }),
}))

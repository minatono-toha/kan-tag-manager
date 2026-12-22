import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useUiStore } from './uiStore'

describe('uiStore', () => {
  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
  })

  it('既定値を持つ', () => {
    const ui = useUiStore()
    expect(ui.selectedEventId).toBeNull()
    expect(ui.shipListDisplayMode).toBe('nameOnly')
    expect(ui.showUnownedShips).toBe(true)
    expect(ui.tagManageShowComment).toBe(false)
    expect(ui.attackSortByMode).toBe('area')
    expect(ui.attackIsAllExpanded).toBe(false)
  })

  it('並べ替え・全展開を切り替える', () => {
    const ui = useUiStore()
    ui.toggleAttackSortMode()
    expect(ui.attackSortByMode).toBe('tag')
    ui.toggleAttackSortMode()
    expect(ui.attackSortByMode).toBe('area')
    ui.toggleAttackAllExpanded()
    expect(ui.attackIsAllExpanded).toBe(true)
  })

  it('モバイル注意は狭い画面でだけ出て、閉じると sessionStorage に残る', () => {
    const ui = useUiStore()
    ui.setWindowWidth(500)
    expect(ui.showMobileNotice).toBe(true)
    ui.dismissMobileNotice()
    expect(ui.showMobileNotice).toBe(false)
    expect(sessionStorage.getItem('mobile-notice-dismissed')).toBe('1')
    setActivePinia(createPinia())
    expect(useUiStore().mobileNoticeDismissed).toBe(true)
  })

  it('広い画面では注意を出さない', () => {
    const ui = useUiStore()
    ui.setWindowWidth(1200)
    expect(ui.showMobileNotice).toBe(false)
  })

  it('艦種タブを切り替え、検索結果を保持する', () => {
    const ui = useUiStore()
    ui.toggleFilter(2)
    ui.toggleFilter(5)
    ui.toggleFilter(2)
    expect(ui.selectedFilterIds).toEqual([5])
    ui.handleShipFilterChange([], true)
    expect(ui.isSearchActive).toBe(true)
    expect(ui.filteredShipsFromSearch).toEqual([])
  })
})

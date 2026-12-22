import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useMasterStore } from './masterStore'
import { useUiStore } from './uiStore'
import { useShipListStore } from './shipListStore'

describe('shipListStore', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('艦種タブが空なら行は無く、選ぶと該当艦が未着任1行で出る', () => {
    const master = useMasterStore()
    master.uniqueOrigs = [
      { name: 'A', spGroupId: 1, orig: 1, filterId: 1, libraryId: 1, bannerId: 1 },
      { name: 'B', spGroupId: 2, orig: 2, filterId: 2, libraryId: 2, bannerId: 2 },
    ] as never
    const ui = useUiStore()
    const list = useShipListStore()
    expect(list.expandedShips).toEqual([])
    ui.toggleFilter(1)
    expect(list.expandedShips.map((s) => s.name)).toEqual(['A'])
    expect(list.expandedShips[0].ownershipCount).toBe(0)
  })

  it('検索中は検索結果を表示し、全選択をトグルできる', () => {
    const master = useMasterStore()
    master.filters = [{ id: 1, label: 'a' }, { id: 2, label: 'b' }]
    const ui = useUiStore()
    const list = useShipListStore()
    expect(list.isAllSelected).toBe(false)
    list.toggleAllFilters()
    expect(ui.selectedFilterIds).toEqual([1, 2])
    expect(list.isAllSelected).toBe(true)
    list.toggleAllFilters()
    expect(ui.selectedFilterIds).toEqual([])
    ui.handleShipFilterChange([{ name: 'S' }] as never, true)
    expect(list.shipsToDisplay).toEqual([{ name: 'S' }])
  })
})

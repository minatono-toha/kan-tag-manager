import { defineStore, storeToRefs } from 'pinia'
import { computed } from 'vue'
import type { Ship, ExpandedShip } from '@/types/interfaces'
import { orderShipRows } from '@/utils/shipSort'
import { useMasterStore } from './masterStore'
import { useOwnershipStore } from './ownershipStore'
import { useUiStore } from './uiStore'

// 艦一覧の表示行。マスタ(艦)・所持データ・艦種タブ/検索から導く計算だけを持ち、自分では状態を持たない。
export const useShipListStore = defineStore('shipList', () => {
  const { uniqueOrigs, shipByBannerId, filters } = storeToRefs(useMasterStore())
  const ownership = useOwnershipStore()
  const { userShipMap } = storeToRefs(ownership)
  const ui = useUiStore()
  const { selectedFilterIds, isSearchActive, filteredShipsFromSearch } = storeToRefs(ui)

  // 所持数に応じて行を増やす(未着任は1行)
  const expandShips = (ships: Ship[]): ExpandedShip[] => {
    const expanded: ExpandedShip[] = []

    for (const ship of ships) {
      const count = ownership.getOwnershipCount(ship.spGroupId)
      // orig を spGroupId で潰す前に、分割行かどうかを退避しておく(艦名末尾の ※ に使う)。
      const isSpGroupSplit = ship.spGroupId !== ship.orig

      // ExpandedShip.orig にグルーピングID(spGroupId)を入れることで、
      // 下流の行/所持/札/特攻キー(${orig}_${shipIndex} 等)を無改修で spGroupId 基準にする。
      if (count === 0) {
        expanded.push({
          ...ship,
          orig: ship.spGroupId,
          isSpGroupSplit,
          shipIndex: 0,
          ownershipCount: 0,
        })
      } else {
        for (let i = 0; i < count; i++) {
          expanded.push({
            ...ship,
            orig: ship.spGroupId,
            isSpGroupSplit,
            shipIndex: i,
            ownershipCount: count,
          })
        }
      }
    }

    return expanded
  }

  const ships = computed(() => {
    if (selectedFilterIds.value.length === 0) return []

    // 並べ替えは艦種で絞り込んだ「後」に行う。分割行(千歳航 等)を分割元(千歳)の直下に寄せる処理は、
    // 分割元がその艦種タブに居るかどうかで結果が変わるため。
    return orderShipRows(
      uniqueOrigs.value.filter((ship) => {
        // 1. Basic check: Does the original ship match?
        if (selectedFilterIds.value.includes(ship.filterId)) return true

        // 2. Extended check: Does any owned variant match?
        const count = ownership.getOwnershipCount(ship.spGroupId)
        for (let i = 0; i < count; i++) {
          const userShip = userShipMap.value.get(`${ship.spGroupId}_${i}`)
          if (userShip) {
            const variant = shipByBannerId.value.get(userShip.variantId)
            if (variant && selectedFilterIds.value.includes(variant.filterId)) {
              return true
            }
          }
        }
        return false
      }),
    )
  })

  const expandedShips = computed(() => {
    const expanded = expandShips(ships.value)

    if (selectedFilterIds.value.length === 0) return expanded

    return expanded.filter((ship) => {
      // Resolve the actual ship type being displayed
      let currentFilterId = ship.filterId
      const userShip = userShipMap.value.get(`${ship.orig}_${ship.shipIndex}`)

      if (userShip) {
        const variant = shipByBannerId.value.get(userShip.variantId)
        if (variant) {
          currentFilterId = variant.filterId
        }
      }

      return selectedFilterIds.value.includes(currentFilterId)
    })
  })

  const shipsToDisplay = computed(() => {
    if (!isSearchActive.value) {
      return expandedShips.value
    }
    return filteredShipsFromSearch.value
  })

  const isAllSelected = computed(() => {
    return selectedFilterIds.value.length === filters.value.length && filters.value.length > 0
  })

  const toggleAllFilters = () => {
    if (isAllSelected.value) selectedFilterIds.value = []
    else selectedFilterIds.value = filters.value.map((f) => f.id)
  }

  return { ships, expandedShips, shipsToDisplay, isAllSelected, toggleAllFilters }
})

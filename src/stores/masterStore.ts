import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { loadMaster } from '@/utils/masterData'
import type { Ship, EventInfo } from '@/types/interfaces'
import { compareShipsByFilterAndLibrary, isBaseFormOf } from '@/utils/shipSort'

// 同梱マスタデータ(艦・艦種フィルタ・イベント一覧)とその読み込みを持つ。
// 利用者の所持データは ownershipStore、艦種タブ・検索の状態は uiStore が持つ。
export const useMasterStore = defineStore('master', () => {
  const allShips = ref<Ship[]>([])
  // 艦の同一性は bannerId（＝ゲーム艦ID / 艦隊分析コードの ship_id）で統一する。
  // 旧 body `id` フィールドは一部の艦（新規追加分）に存在せず信頼できないため使わない。
  const shipByBannerId = ref<Map<number, Ship>>(new Map())
  const uniqueOrigs = ref<Ship[]>([])
  const filters = ref<{ id: number; label: string }[]>([])

  const events = ref<EventInfo[]>([])
  const eventsLoading = ref(false)
  const eventsLoaded = ref(false)
  let eventsInflight: Promise<void> | null = null

  // 各グループ(spGroupId)の代表は「基本艦」= 最も改装段階の低い形態。
  // 未着任時に行へ出る形態であり、createDefaultUserShip の既定変種でもある。
  const getUniqueOrigs = () => {
    const map = new Map<number, Ship>()
    for (const ship of allShips.value) {
      if (isBaseFormOf(ship, map.get(ship.spGroupId))) {
        map.set(ship.spGroupId, ship)
      }
    }
    uniqueOrigs.value = Array.from(map.values()).sort(compareShipsByFilterAndLibrary)
  }

  const fetchShips = async (force = false) => {
    if (!force && allShips.value.length > 0) return

    const docs = await loadMaster('shiplist')
    const list = docs.map((doc) => {
      const data = doc as Ship
      // spGroupId 未設定の艦は系統ID(orig)を既定値にする(後方互換)。
      return { ...data, spGroupId: data.spGroupId ?? data.orig }
    })
    allShips.value = list

    // bannerId は艦の同一性キー。欠落/重複があると変種解決が別艦に化けるため検知する。
    const bannerIndex = new Map<number, Ship>()
    const missingBannerId: string[] = []
    const duplicatedBannerId: string[] = []
    for (const ship of list) {
      if (ship.bannerId == null) {
        missingBannerId.push(ship.name)
        continue
      }
      const existing = bannerIndex.get(ship.bannerId)
      if (existing) {
        duplicatedBannerId.push(`bannerId=${ship.bannerId}: ${existing.name} / ${ship.name}`)
      }
      bannerIndex.set(ship.bannerId, ship)
    }
    if (missingBannerId.length > 0) {
      console.warn('[masterStore] bannerId が欠落した艦があります(艦種タブが誤表示されます):', missingBannerId)
    }
    if (duplicatedBannerId.length > 0) {
      console.warn('[masterStore] bannerId が重複しています(片方が別艦として解決されます):', duplicatedBannerId)
    }

    shipByBannerId.value = bannerIndex
    getUniqueOrigs()
  }

  const fetchFilters = async (force = false) => {
    if (!force && filters.value.length > 0) return

    const docs = await loadMaster('filter')
    filters.value = docs
      .map((data) => {
        return { id: Number(data.filterId), label: data.filtertype_jp }
      })
      .filter((f) => !isNaN(f.id))
      .sort((a, b) => a.id - b.id)
  }

  const fetchEvents = async (force = false) => {
    if (!force && eventsLoaded.value) return
    // 同時に呼ばれたら1回の読み込みにまとめる(呼んだ順に完了処理が走る)
    if (eventsInflight) return eventsInflight

    eventsLoading.value = true
    eventsInflight = (async () => {
      try {
        events.value = (await loadMaster('eventinfo')) as EventInfo[]
        eventsLoaded.value = true
      } catch (error) {
        console.error('Failed to fetch events:', error)
        throw error
      } finally {
        eventsLoading.value = false
        eventsInflight = null
      }
    })()
    return eventsInflight
  }

  const sortedEvents = computed(() => {
    return [...events.value].sort((a, b) => b.eventId - a.eventId)
  })

  return {
    allShips,
    shipByBannerId,
    uniqueOrigs,
    filters,
    events,
    eventsLoading,
    sortedEvents,
    fetchShips,
    fetchFilters,
    fetchEvents,
  }
})

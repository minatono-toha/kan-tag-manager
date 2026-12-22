import { defineStore, storeToRefs } from 'pinia'
import { ref, watch } from 'vue'
import type { UserShip } from '@/types/interfaces'
import { saveUserShip, getAllUserShips, deleteUserShip } from '@/utils/indexedDB'
import { useMasterStore } from './masterStore'
import { useDatasetStore } from './datasetStore'

// 利用者の所持艦データ(端末の IndexedDB に保存)。
// 起動時に1回読み込み、データセットが切り替わったとき(datasetStore の datasetRevision の更新)に読み直す。
export const useOwnershipStore = defineStore('ownership', () => {
  const { allShips, uniqueOrigs } = storeToRefs(useMasterStore())
  const { datasetRevision } = storeToRefs(useDatasetStore())

  // Map<`${orig}_${shipIndex}`, UserShip>
  const userShipMap = ref<Map<string, UserShip>>(new Map())
  // 艦ごとの所持数(Map<orig, count>)。毎回数え直さないための索引
  const ownershipCountMap = ref<Map<number, number>>(new Map())

  // 読み込みの世代番号。読み込み中にさらに切り替わったとき、古い読み込みの結果は捨てる。
  let loadGeneration = 0

  const loadUserShips = async () => {
    const generation = ++loadGeneration
    try {
      const allData = await getAllUserShips()
      if (generation !== loadGeneration) return
      const uMap = new Map<string, UserShip>()
      const cMap = new Map<number, number>()

      allData.forEach((ship) => {
        uMap.set(`${ship.orig}_${ship.shipIndex}`, ship)
        cMap.set(ship.orig, (cMap.get(ship.orig) || 0) + 1)
      })

      userShipMap.value = uMap
      ownershipCountMap.value = cMap
    } catch (error) {
      if (generation !== loadGeneration) return
      console.error('Error loading user ships:', error)
    }
  }

  const createDefaultUserShip = (orig: number, index: number): UserShip => {
    // orig はグルーピングID(spGroupId)。既定の変種(基本艦)の bannerId を初期値にする。
    const baseShip = uniqueOrigs.value.find((s) => s.spGroupId === orig)
    const variantId = baseShip ? baseShip.bannerId : orig

    return {
      orig,
      shipIndex: index,
      variantId,
      lv: 99,
      st: [0, 0, 0, 0, 0, 0, 0],
      exp: [0, 0, 0],
      ex: 0,
      sp: [],
    }
  }

  const getOwnershipCount = (orig: number): number => {
    return ownershipCountMap.value.get(orig) || 0
  }

  // 以降の更新は Map を作り直して代入する(利用側の computed / v-memo が変更を拾えるように)。

  // 所持数を1つ増やす(最大30)
  const incrementShipCount = async (orig: number) => {
    const currentCount = getOwnershipCount(orig)
    if (currentCount >= 30) return

    const newIndex = currentCount // 0-based index
    const newUserShip = createDefaultUserShip(orig, newIndex)

    const revision = datasetRevision.value
    await saveUserShip(newUserShip)
    // 保存中にデータセットが切り替わったら、旧データセットの内容を画面に反映しない
    if (revision !== datasetRevision.value) return

    const newUserMap = new Map(userShipMap.value)
    newUserMap.set(`${orig}_${newIndex}`, newUserShip)
    userShipMap.value = newUserMap

    const newCountMap = new Map(ownershipCountMap.value)
    newCountMap.set(orig, currentCount + 1)
    ownershipCountMap.value = newCountMap
  }

  // 所持数を1つ減らす(最小0)
  const decrementShipCount = async (orig: number) => {
    const currentCount = getOwnershipCount(orig)
    if (currentCount <= 0) return

    const lastIndex = currentCount - 1
    const revision = datasetRevision.value
    await deleteUserShip(orig, lastIndex)
    if (revision !== datasetRevision.value) return

    const newUserMap = new Map(userShipMap.value)
    newUserMap.delete(`${orig}_${lastIndex}`)
    userShipMap.value = newUserMap

    const newCountMap = new Map(ownershipCountMap.value)
    newCountMap.set(orig, currentCount - 1)
    ownershipCountMap.value = newCountMap
  }

  const updateShipVariant = async (orig: number, shipIndex: number, variantId: number) => {
    const key = `${orig}_${shipIndex}`
    const existing = userShipMap.value.get(key)

    let updated: UserShip
    if (existing) {
      updated = { ...existing, variantId }
    } else {
      // Safety fallback if no UserShip record exists yet for this slot
      updated = createDefaultUserShip(orig, shipIndex)
      updated.variantId = variantId
    }
    const revision = datasetRevision.value
    await saveUserShip(updated)
    if (revision !== datasetRevision.value) return
    const newMap = new Map(userShipMap.value)
    newMap.set(key, updated)
    userShipMap.value = newMap
  }

  // データセットが切り替わったら、旧データセットの所持データを残さないよう空にしてから読み直す。
  watch(datasetRevision, async () => {
    userShipMap.value = new Map()
    ownershipCountMap.value = new Map()
    await loadUserShips()
  })

  // 艦一覧が(再)読み込みされたら所持データも読み直す
  watch(allShips, async () => {
    await loadUserShips()
  })

  return {
    userShipMap,
    ownershipCountMap,
    loadUserShips,
    getOwnershipCount,
    incrementShipCount,
    decrementShipCount,
    updateShipVariant,
  }
})

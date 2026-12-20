import { ref, computed, watch } from 'vue'
import { db } from '@/firebase'
import { collection, query, where } from 'firebase/firestore'
import { getDocsCached } from '@/utils/firestoreCache'
import type { ShipWithSpAttack, Event, ExpandedShip } from '@/types/interfaces'
import type { Ref } from 'vue'
import type { AttackSortMode, SortOrder } from '@/types/ui'

export function useAttackData(selectedEventId: Ref<number | null>, filteredUniqueOrigs: Ref<ExpandedShip[]>) {
  const eventMaps = ref<Event[]>([])
  const tagMap = ref<Record<number, { tagName: string; tagColor: string }>>({})
  const shipsWithSpAttack = ref<ShipWithSpAttack[]>([])
  const loading = ref(false)
  const spAttackCache = ref<Record<number, Record<string, number>>>({})

  // Sorting
  const sortKey = ref<string | null>(null)
  const sortOrder = ref<SortOrder>('desc')
  const sortByMode = ref<AttackSortMode>('area')

  // Expansion states
  const expandedStageNums = ref<number[]>([])
  const expandedTagIds = ref<number[]>([])

  const fetchEventMaps = async () => {
    if (!selectedEventId.value) return
    const q = query(collection(db, 'eventmap'), where('eventId', '==', selectedEventId.value))
    const snap = await getDocsCached(`eventmap:${selectedEventId.value}`, q)
    eventMaps.value = snap.docs.map((doc) => doc.data() as Event)
  }

  const fetchTags = async () => {
    if (!selectedEventId.value) return
    const q = query(collection(db, 'tags'), where('eventId', '==', selectedEventId.value))
    const snap = await getDocsCached(`tags:${selectedEventId.value}`, q)
    const map: Record<number, { tagName: string; tagColor: string }> = {}
    snap.forEach((doc) => {
      const data = doc.data()
      if (typeof data.tagId === 'number') {
        map[data.tagId] = {
          tagName: data.tagName,
          tagColor: data.tagColor,
        }
      }
    })
    tagMap.value = map
  }

  const fetchAllSpAttackData = async () => {
    if (!selectedEventId.value) return
    loading.value = true
    try {
      const mainQ = query(collection(db, 'maintable'), where('eventId', '==', selectedEventId.value))
      const [, , snap] = await Promise.all([
        fetchEventMaps(),
        fetchTags(),
        getDocsCached(`maintable:${selectedEventId.value}`, mainQ),
      ])
      // 既定は全展開。海域と札の両方が揃ってからでないとグループを列挙できないので、
      // 個々の fetch ではなくここでまとめて設定する。
      expandAllGroups()
      const results: Record<number, Record<string, number>> = {}
      snap.forEach((doc) => {
        const data = doc.data()
        // maintable も spGroupId 単位で特攻を持つ(未設定なら orig を既定値に=後方互換)。
        const groupId: number = data.spGroupId ?? data.orig
        results[groupId] = {}
        for (const map of eventMaps.value) {
          const mapKey = `mapId_${map.mapId}`
          if (typeof data[mapKey] === 'number') {
            results[groupId][mapKey] = data[mapKey]
          }
        }
      })
      spAttackCache.value = results
      updateShipsWithSpAttack()
    } catch (error) {
      // 取得失敗は画面上部の案内(useMasterDataStatus)で知らせる。ここでは表示を止めない。
      console.error('Error fetching attack data:', error)
    } finally {
      loading.value = false
    }
  }

  const updateShipsWithSpAttack = () => {
    shipsWithSpAttack.value = filteredUniqueOrigs.value.map((ship) => ({
      ...ship,
      spAttackData: spAttackCache.value[ship.orig] || {},
    }))
  }

  const sortedShips = computed(() => {
    if (!sortKey.value) {
      // 並び順は上流(useShips.ships)で orderShipRows 済み(分割行を分割元の直下に寄せてある)。
      // ここで filterId/libraryId だけの単純ソートをかけ直すと、その並びが失われて崩れるため
      // 何もせずそのまま渡す。
      return [...shipsWithSpAttack.value]
    }
    return [...shipsWithSpAttack.value].sort((a, b) => {
      const aVal = a.spAttackData[sortKey.value!]
      const bVal = b.spAttackData[sortKey.value!]
      const aNum = typeof aVal === 'number' ? aVal : -Infinity
      const bNum = typeof bVal === 'number' ? bVal : -Infinity
      return sortOrder.value === 'asc' ? aNum - bNum : bNum - aNum
    })
  })

  const stageGroups = computed(() => {
    const groups: { stageNum: number; maps: Event[] }[] = []
    const mapByStage: Record<number, Event[]> = {}
    for (const map of eventMaps.value) {
      if (!mapByStage[map.stageNum]) mapByStage[map.stageNum] = []
      mapByStage[map.stageNum].push(map)
    }
    Object.keys(mapByStage)
      .sort((a, b) => Number(a) - Number(b))
      .forEach((stageNum) => {
        // Sort maps by mapId in ascending order
        const sortedMaps = mapByStage[Number(stageNum)].sort((a, b) => a.mapId - b.mapId)
        groups.push({ stageNum: Number(stageNum), maps: sortedMaps })
      })
    return groups
  })

  const tagGroups = computed(() => {
    const mapsByTag = new Map<number, Event[]>()
    for (const map of eventMaps.value) {
      const ids = [map.tagId1, map.tagId2, map.tagId3, map.tagId4]
      const seen = new Set<number>()
      for (const tagId of ids) {
        if (!tagId || seen.has(tagId) || !tagMap.value[tagId]) continue
        seen.add(tagId)
        const arr = mapsByTag.get(tagId)
        if (arr) arr.push(map)
        else mapsByTag.set(tagId, [map])
      }
    }

    const groups: { tagId: number; tagName: string; tagColor: string; maps: Event[] }[] = []
    const tagIds = Array.from(mapsByTag.keys()).sort((a, b) => a - b)
    for (const tagId of tagIds) {
      const maps = mapsByTag.get(tagId)!
      maps.sort((a, b) => (a.stageNum !== b.stageNum ? a.stageNum - b.stageNum : a.mapId - b.mapId))
      groups.push({
        tagId,
        tagName: tagMap.value[tagId].tagName,
        tagColor: tagMap.value[tagId].tagColor,
        maps,
      })
    }
    return groups
  })

  const sortBy = (key: string) => {
    if (sortKey.value === key) {
      if (sortOrder.value === 'desc') {
        sortOrder.value = 'asc'
      } else if (sortOrder.value === 'asc') {
        sortKey.value = null
      }
    } else {
      sortKey.value = key
      sortOrder.value = 'desc'
    }
  }

  const toggleStage = (stageNum: number) => {
    const idx = expandedStageNums.value.indexOf(stageNum)
    if (idx >= 0) {
      expandedStageNums.value.splice(idx, 1)
    } else {
      expandedStageNums.value.push(stageNum)
    }
  }

  const toggleTag = (tagId: number) => {
    const idx = expandedTagIds.value.indexOf(tagId)
    if (idx >= 0) {
      expandedTagIds.value.splice(idx, 1)
    } else {
      expandedTagIds.value.push(tagId)
    }
  }

  const toggleSortMode = () => {
    sortByMode.value = sortByMode.value === 'area' ? 'tag' : 'area'
  }

  const isExpanded = (stageNum: number) => expandedStageNums.value.includes(stageNum)
  const isTagExpanded = (tagId: number) => expandedTagIds.value.includes(tagId)

  // Expand/Collapse All Logic
  const isAllExpanded = computed(() => {
    if (sortByMode.value === 'area') {
      if (stageGroups.value.length === 0) return false
      return stageGroups.value.every(group => expandedStageNums.value.includes(group.stageNum))
    } else {
      if (tagGroups.value.length === 0) return false
      return tagGroups.value.every(group => expandedTagIds.value.includes(group.tagId))
    }
  })

  // 海域順・札順のどちらのグループも展開する。
  // 既定表示で使うほか、並べ替えを切り替えても展開状態が保たれるようにする。
  const expandAllGroups = () => {
    expandedStageNums.value = stageGroups.value.map((group) => group.stageNum)
    expandedTagIds.value = tagGroups.value.map((group) => group.tagId)
  }

  const toggleAllStages = () => {
    if (sortByMode.value === 'area') {
      if (isAllExpanded.value) {
        // Collapse all
        expandedStageNums.value = []
      } else {
        // Expand all
        expandedStageNums.value = stageGroups.value.map(group => group.stageNum)
      }
    } else {
      if (isAllExpanded.value) {
        // Collapse all
        expandedTagIds.value = []
      } else {
        // Expand all
        expandedTagIds.value = tagGroups.value.map(group => group.tagId)
      }
    }
  }

  watch(() => filteredUniqueOrigs.value, updateShipsWithSpAttack)
  watch(() => selectedEventId.value, () => {
    if (selectedEventId.value) {
      fetchAllSpAttackData()
    }
  })

  return {
    eventMaps,
    tagMap,
    shipsWithSpAttack,
    loading,
    sortKey,
    sortOrder,
    sortByMode,
    expandedStageNums,
    expandedTagIds,
    sortedShips,
    stageGroups,
    tagGroups,
    fetchAllSpAttackData,
    sortBy,
    toggleStage,
    toggleTag,
    toggleSortMode,
    isExpanded,
    isTagExpanded,
    toggleAllStages,
    isAllExpanded
  }
}

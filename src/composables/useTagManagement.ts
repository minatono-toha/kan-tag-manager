import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import type { ExpandedShip, TagManagement } from '@/types/interfaces'
import { loadEventMaster } from '@/utils/masterData'
import {
  saveTagManagement,
  getAllTagManagementForEvent
} from '@/utils/indexedDB'
import { compareStages } from '@/utils/stageUtils'
import { GIMMICK_STAGE, collectGimmickTags } from '@/utils/gimmickTags'

export interface TagDef {
  tagId: number
  tagName: string
  tagColor: string
}

export interface EventTagDefs {
  tagMap: Record<number, TagDef>
  stageTagMap: Record<string, TagDef[]>
  stageOptions: string[]
}

// イベントの tags と eventmap から、札定義・海域ごとの札・海域の選択肢を組み立てる。
// 取得に失敗したら例外を投げる(呼び出し側で扱う)。
export async function loadEventTagDefs(eventId: number): Promise<EventTagDefs> {
  // 1. Fetch tags
  const tagDocs = await loadEventMaster('tags', eventId)
  const tMap: Record<number, TagDef> = {}
  tagDocs.forEach((data) => {
    const id = Number(data.tagId)
    if (!isNaN(id) && id !== 0) {
      tMap[id] = {
        tagId: id,
        tagName: data.tagName || '',
        tagColor: data.tagColor || '',
      }
    }
  })

  // 2. Fetch eventmap (stages)
  const mapDocs = await loadEventMaster('eventmap', eventId)

  const stages = new Set<string>()
  const sTagMap: Record<string, TagDef[]> = {}

  mapDocs.forEach((data) => {
    if (data.stage) {
      stages.add(data.stage)

      // Collect tags for this stage
      const tagsForStage: TagDef[] = []
      ;[data.tagId1, data.tagId2, data.tagId3, data.tagId4].forEach((rawId) => {
        const id = Number(rawId)
        if (!isNaN(id) && id !== 0 && tMap[id]) {
          tagsForStage.push(tMap[id])
        }
      })

      // Deduplicate based on tagId
      const uniqueTags = tagsForStage.filter(
        (tag, index, self) => index === self.findIndex((t) => t.tagId === tag.tagId),
      )

      if (uniqueTags.length > 0) {
        sTagMap[data.stage] = uniqueTags
      }
    }
  })

  // 攻略に使われない札(ギミック用)は eventmap に出てこないので、
  // 擬似海域「ギミック用」の札として持たせて割当先から選べるようにする。
  // 該当が無いイベントではキーごと作らない(選択肢は '-' 表示になる)。
  const gimmickTags = collectGimmickTags(tMap, sTagMap)
  if (gimmickTags.length > 0) {
    sTagMap[GIMMICK_STAGE] = gimmickTags
  }

  // stageOptions は eventmap 由来の海域のみ。擬似海域は札選択側で別枠に出す。
  return { tagMap: tMap, stageTagMap: sTagMap, stageOptions: Array.from(stages).sort(compareStages) }
}

export function useTagManagement(selectedEventId: Ref<number | null>, ships: Ref<ExpandedShip[]>) {
  // Key format: `${orig}_${shipIndex}`
  const tagManagementData = ref<Map<string, TagManagement>>(new Map())
  const stageOptions = ref<string[]>([])
  const stageTagMap = ref<Record<string, TagDef[]>>({})
  const tagMap = ref<Record<number, TagDef>>({})
  const loading = ref(false)

  // Fetch stage options and tags from eventmap and tags collections
  const fetchData = async (eventId: number) => {
    if (!eventId) return

    try {
      loading.value = true
      const defs = await loadEventTagDefs(eventId)
      tagMap.value = defs.tagMap
      stageTagMap.value = defs.stageTagMap
      stageOptions.value = defs.stageOptions
    } catch (error) {
      console.error('Error fetching stage and tag options:', error)
    } finally {
      loading.value = false
    }
  }

  // Load tag management data from IndexedDB
  const loadTagManagementData = async (eventId: number, shipList: ExpandedShip[]) => {
    if (!eventId || shipList.length === 0) {
      tagManagementData.value.clear()
      return
    }

    loading.value = true
    try {
      const allData = await getAllTagManagementForEvent(eventId)
      const dataMap = new Map<string, TagManagement>()

      // Create map from loaded data (key: `${orig}_${shipIndex}`)
      allData.forEach((item) => {
        const key = `${item.orig}_${item.shipIndex}`
        dataMap.set(key, item)
      })

      // For ships without data, create default entries
      shipList.forEach((ship) => {
        const key = `${ship.orig}_${ship.shipIndex}`
        if (!dataMap.has(key)) {
          dataMap.set(key, {
            eventId,
            orig: ship.orig,
            shipIndex: ship.shipIndex,
            assigned: false,
            preserve: false,
            targetStage: '',
            tagId: 0,
            comment: ''
          })
        }
      })

      tagManagementData.value = dataMap
    } catch (error) {
      console.error('Error loading tag management data:', error)
    } finally {
      loading.value = false
    }
  }

  // Database save: Debounced to avoid excessive writes
  const dbSaveDebounced = useDebounceFn(async (data: TagManagement) => {
    try {
      await saveTagManagement(data)
    } catch (error) {
      console.error('Error saving tag management data to IndexedDB:', error)
    }
  }, 1000)

  // Update tag management data (Immediate UI feedback + debounced DB save)
  const updateTagManagement = async (data: TagManagement) => {
    const key = `${data.orig}_${data.shipIndex}`
    // Create a new map reference to trigger reactivity if using ref(Map)
    const newMap = new Map(tagManagementData.value)
    newMap.set(key, data)
    tagManagementData.value = newMap

    // 2. Queue background save to IndexedDB
    dbSaveDebounced(data)
  }

  // Get tag management data for a specific ship instance (with default values)
  const getTagManagementForShip = (orig: number, shipIndex: number): TagManagement => {
    const key = `${orig}_${shipIndex}`
    const existing = tagManagementData.value.get(key)
    if (existing) return existing

    // Return default values
    return {
      eventId: selectedEventId.value || 0,
      orig,
      shipIndex,
      assigned: false,
      preserve: false,
      targetStage: '',
      tagId: 0,
      comment: ''
    }
  }

  // Watch for event changes
  watch(() => selectedEventId.value, async (newEventId) => {
    if (newEventId) {
      await fetchData(newEventId)
      await loadTagManagementData(newEventId, ships.value)
    } else {
      stageOptions.value = []
      stageTagMap.value = {}
      tagMap.value = {}
      tagManagementData.value.clear()
    }
  })

  // Watch for ship changes
  watch(() => ships.value, async (newShips) => {
    if (selectedEventId.value && newShips.length > 0) {
      await loadTagManagementData(selectedEventId.value, newShips)
    }
  })

  return {
    tagManagementData,
    stageOptions,
    stageTagMap,
    tagMap,
    loading,
    fetchData,
    loadTagManagementData,
    updateTagManagement,
    getTagManagementForShip
  }
}

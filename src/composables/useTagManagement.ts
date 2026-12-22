import { ref, watch } from 'vue'
import type { Ref } from 'vue'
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

// 札の保存を遅らせる時間(連続した編集をまとめて書く)
const SAVE_DELAY_MS = 1000

export function useTagManagement(
  selectedEventId: Ref<number | null>,
  ships: Ref<ExpandedShip[]>,
  // 使用中のデータセットの中身が差し替わるたびに増える番号(datasetStore.datasetRevision)。
  datasetRevision?: Ref<number>,
) {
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

  // 読み込みの世代番号。読み込み中にさらに切り替わったとき、古い読み込みの結果は捨てる。
  let loadGeneration = 0

  // Load tag management data from IndexedDB
  const loadTagManagementData = async (eventId: number, shipList: ExpandedShip[]) => {
    const generation = ++loadGeneration
    if (!eventId || shipList.length === 0) {
      tagManagementData.value.clear()
      loading.value = false
      return
    }

    loading.value = true
    try {
      const allData = await getAllTagManagementForEvent(eventId)
      if (generation !== loadGeneration) return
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
      if (generation === loadGeneration) console.error('Error loading tag management data:', error)
    } finally {
      if (generation === loadGeneration) loading.value = false
    }
  }

  // 保存は一定時間まとめて遅らせる。艦ごとの最新の内容だけを持ち、時間が来たらまとめて書く。
  // 保存先は書き込み時点の使用中データセットなので、データセットを切り替える前に
  // flushPendingSaves で書き出しておく(切替先に書かれてしまわないように)。
  const pendingSaves = new Map<string, TagManagement>()
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let flushChain: Promise<void> = Promise.resolve()

  const writePendingSaves = async () => {
    const items = Array.from(pendingSaves.values())
    pendingSaves.clear()
    for (const data of items) {
      try {
        await saveTagManagement(data)
      } catch (error) {
        console.error('Error saving tag management data to IndexedDB:', error)
      }
    }
  }

  const flushPendingSaves = (): Promise<void> => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    flushChain = flushChain.then(writePendingSaves)
    return flushChain
  }

  const dbSaveDebounced = (data: TagManagement) => {
    pendingSaves.set(`${data.eventId}_${data.orig}_${data.shipIndex}`, data)
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      void flushPendingSaves()
    }, SAVE_DELAY_MS)
  }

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

  // データセットが切り替わったら、旧データセットの札データを空にしてから読み直す。
  // 艦の行(ships)は変わらないので、上の watch では拾えない。
  if (datasetRevision) {
    watch(datasetRevision, async () => {
      tagManagementData.value = new Map()
      await loadTagManagementData(selectedEventId.value ?? 0, ships.value)
    })
  }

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
    flushPendingSaves,
    updateTagManagement,
    getTagManagementForShip
  }
}

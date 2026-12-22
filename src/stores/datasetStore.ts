import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  getActiveDatasetId,
  setActiveDatasetId,
  listDatasets,
  putDataset,
  deleteDatasetData,
  initDB,
  getAllTagManagementForEvent,
  getAllUserShips,
  replaceDatasetData,
} from '@/utils/indexedDB'
import type { TagManagement, Ship, UserShip } from '@/types/interfaces'
import {
  generateFleetAnalysisJSON,
  type FleetAnalysisShip,
} from '@/utils/jsonUtils'
import type { ImportMode } from '@/types/ui'
import { parseTagFromTargetStage } from '@/utils/tagStage'
import {
  getAmbiguousBannerIds,
  normalizeShipName,
  type AmbiguousShipResolver,
} from '@/utils/ambiguousShips'

interface Dataset {
  id: string
  name: string
  createdAt: number
}

type FleetTagDef = { tagId: number; tagName: string }

export interface ImportFleetOptions {
  fileContent: string
  newDatasetName: string
  allShips: Ship[]
  selectedEventId: number
  tagMap: Record<number, FleetTagDef>
  stageTagMap: Record<string, FleetTagDef[]>
  // 札の付いていない海域は stageTagMap に含まれないため、海域一覧も受け取る
  stageOptions: string[]
  mode: 'overwrite' | 'new'
}

export const useDatasetStore = defineStore('dataset', () => {
  const datasets = ref<Dataset[]>([])
  const activeDatasetId = ref<string>('')

  // 使用中のデータセットの中身(所持データ・札データ)が差し替わるたびに増える番号。
  // 切替・使用中の削除・取り込み(上書き含む)の完了後に1つ進む。
  // 所持データ・札データの各ストアはこれを watch して読み直す(ここから各ストアは呼ばない=循環しない)。
  const datasetRevision = ref(0)
  const markDatasetChanged = () => {
    datasetRevision.value++
  }

  // 使用中のデータセットを変える操作の直前に走らせる処理(札データの未保存分の書き出しなど)。
  // 保存先は「書き込み時点の使用中データセット」なので、切り替える前に済ませておく必要がある。
  const beforeChangeHooks: Array<() => Promise<void>> = []
  const onBeforeDatasetChange = (hook: () => Promise<void>) => {
    beforeChangeHooks.push(hook)
  }
  const runBeforeChange = async () => {
    for (const hook of beforeChangeHooks) {
      try {
        await hook()
      } catch (e) {
        console.error('datasetStore: before-change hook failed', e)
      }
    }
  }

  // 切替・削除・取り込みは1つずつ順に行う(連打しても DB の使用中と画面の使用中がずれない)。
  let operationChain: Promise<unknown> = Promise.resolve()
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = operationChain.then(task, task)
    operationChain = run.catch(() => undefined)
    return run
  }

  // v1 からの移行を含む DB の初期化を待ってから、データセット一覧と使用中のデータセットを読み込む。
  const loadDatasets = async () => {
    try {
      await initDB()
      datasets.value = await listDatasets()
      activeDatasetId.value = await getActiveDatasetId()
    } catch (e) {
      console.error('datasetStore: Failed to load datasets', e)
    }
  }

  const newDatasetRecord = (name: string): Dataset => ({
    id: `ds_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    createdAt: Date.now(),
  })

  const addDataset = async (name: string): Promise<string> => {
    const newDs = newDatasetRecord(name)
    const id = newDs.id
    await putDataset(newDs)
    datasets.value.push(newDs)
    return id
  }

  // 使用中のデータセットを消したときは true を返す(残りのデータセットに切り替わり、
  // 所持データ・札データは datasetRevision の更新で読み直される)。
  // 消すのは v2 DB 内の該当データセットの行だけ(v1 の DB には触れない)。
  const deleteDataset = (id: string): Promise<boolean> => serialized(() => deleteDatasetNow(id))

  const deleteDatasetNow = async (id: string): Promise<boolean> => {
    if (datasets.value.length <= 1) return false

    const isActive = id === activeDatasetId.value
    const fallback = datasets.value.find((d) => d.id !== id)
    if (!fallback) {
      console.error('datasetStore: No fallback dataset found')
      return false
    }

    try {
      // 使用中を消す場合は先に切り替えておく(途中で失敗しても使用中が存在しない状態にならない)。
      if (isActive) {
        await runBeforeChange()
        await setActiveDatasetId(fallback.id)
      }
      await deleteDatasetData(id)
      datasets.value = datasets.value.filter((d) => d.id !== id)
      if (isActive) {
        activeDatasetId.value = fallback.id
        markDatasetChanged()
      }
      return isActive
    } catch (e) {
      console.error('datasetStore: Error deleting dataset:', e)
      return false
    }
  }

  // 使用中のデータセットを切り替える。ページの再読み込みはせず、datasetRevision の更新で
  // 所持データ・札データが読み直される。
  const switchDataset = (id: string): Promise<void> =>
    serialized(async () => {
      if (id === activeDatasetId.value) return
      await runBeforeChange()
      await setActiveDatasetId(id)
      activeDatasetId.value = id
      markDatasetChanged()
    })

  const renameDataset = async (id: string, newName: string) => {
    const ds = datasets.value.find((d) => d.id === id)
    if (ds) {
      await putDataset({ ...ds, name: newName })
      ds.name = newName
    }
  }

  const importDataset = (options: ImportFleetOptions): Promise<void> =>
    serialized(() => importDatasetNow(options))

  const importDatasetNow = async (options: ImportFleetOptions): Promise<void> => {
    const {
      fileContent,
      newDatasetName,
      allShips,
      selectedEventId,
      stageTagMap,
      stageOptions,
      mode,
    } = options
    // 検証に失敗したら DB には何も触れない。
    const { parseFleetAnalysisJSON } = await import('@/utils/fleetAnalysisParser')
    const parsed = parseFleetAnalysisJSON(fileContent)

    await runBeforeChange()
    const originalId = await getActiveDatasetId()
    const newDataset: Dataset | null = mode === 'new' ? newDatasetRecord(newDatasetName) : null
    const targetId = newDataset ? newDataset.id : originalId

    // 艦隊分析コードの ship_id(bannerId)→ グルーピングID(spGroupId) 対応。
    const bannerToOrig = new Map<number, number>()
    for (const s of allShips) {
      if (s.bannerId) bannerToOrig.set(s.bannerId, s.spGroupId)
    }

    const globalIndexMap = new Map<number, number>()
    const userShipBatch: UserShip[] = []
    const tagBatch: TagManagement[] = []

    for (const p of parsed) {
      const orig = bannerToOrig.get(p.ship_id)
      if (!orig) continue

      const currentIndex = globalIndexMap.get(orig) || 0
      globalIndexMap.set(orig, currentIndex + 1)

      userShipBatch.push({
        uniqueId: p.id,
        orig,
        shipIndex: currentIndex,
        variantId: p.ship_id,
        lv: p.lv,
        st: p.st,
        exp: p.exp,
        ex: p.ex,
        sp: p.sp,
      })

      if (selectedEventId) {
        let foundStage = ''

        // 本アプリが出力したコードには割当先の海域が入っているので、それを優先する。
        // 同じ札が複数の海域で使われるため、札からの推測では最初の海域になってしまう。
        if (p.ktm_stage) {
          const tag = stageTagMap[p.ktm_stage]?.find((t) => t.tagId === p.area)
          if (tag) {
            foundStage = p.ktm_stage
          } else if (p.area === 0 && stageOptions.includes(p.ktm_stage)) {
            // 札を選ばずに海域だけ決めていた場合。
            foundStage = p.ktm_stage
          }
        }

        // 海域が特定できなければ(ゲーム由来のコードなど)従来どおり札から推測する。
        if (!foundStage) {
          for (const [stage, tags] of Object.entries(stageTagMap)) {
            if (tags.some((t) => t.tagId === p.area)) {
              foundStage = stage
              break
            }
          }
        }

        tagBatch.push({
          eventId: selectedEventId,
          orig,
          shipIndex: currentIndex,
          // ゲーム由来のコードには ktm_assigned が無いので、その場合は札あり=割当済みとみなす。
          assigned: p.ktm_assigned ?? p.area > 0,
          // 手動割当と同じく海域名のみを保持する(札は tagId で持つ)。
          targetStage: foundStage,
          tagId: p.area,
          preserve: false,
          comment: '',
        })
      }
    }

    // 削除・書き込み(新規ならデータセット作成と使用中の切替も)を 1 トランザクションで行う。
    // 失敗すれば全体が巻き戻り、元のデータも、中途半端なデータセットも残らない。
    await replaceDatasetData(
      targetId,
      { userShips: userShipBatch, tagManagement: tagBatch },
      ['userShips', 'tagManagement'],
      newDataset ? { createDataset: newDataset, activate: true } : undefined,
    )
    if (newDataset) {
      datasets.value.push(newDataset)
      activeDatasetId.value = newDataset.id
    }
    markDatasetChanged()
  }

  const exportDataset = async (_allShips: Ship[], selectedEventId: number) => {
    const userShips = await getAllUserShips()
    const eventTags = await getAllTagManagementForEvent(selectedEventId)
    const tagManagementMap = new Map<string, TagManagement>()
    for (const t of eventTags) tagManagementMap.set(`${t.orig}_${t.shipIndex}`, t)

    let maxId = 0
    for (const ship of userShips) {
      if (ship.uniqueId && ship.uniqueId > maxId) maxId = ship.uniqueId
    }

    const result: FleetAnalysisShip[] = []
    for (const ship of userShips) {
      const key = `${ship.orig}_${ship.shipIndex}`
      const tm = tagManagementMap.get(key)
      // area には割当先の札IDをそのまま出す(割当先だけ決めた艦も札を保持する)。
      // 「割当済み」かどうかは area では表現できないので ktm_assigned に持たせる。
      const area = tm?.tagId || 0
      // 同じ札が複数の海域で使われるため、割当先の海域も別に出力する。
      // 旧バージョンが保存した "E-4-3 (札名)" 形式のデータも海域だけにして出す。
      const stage = tm?.targetStage ? parseTagFromTargetStage(tm.targetStage)?.stage : ''

      let shipId = ship.uniqueId
      if (!shipId) {
        maxId += 1
        shipId = maxId
      }

      result.push({
        id: shipId,
        ship_id: ship.variantId,
        lv: ship.lv,
        st: ship.st,
        exp: ship.exp,
        area,
        ex: ship.ex,
        sp: ship.sp,
        ktm_assigned: tm?.assigned ?? false,
        ...(stage ? { ktm_stage: stage } : {}),
      })
    }

    return generateFleetAnalysisJSON(result)
  }

  // 艦種の選択でユーザーがキャンセルした場合は null を返す(DBは一切変更しない)。
  const importShipCsv = async (
    csvContent: string,
    mode: ImportMode | 'overwrite' | 'new',
    allShips: Ship[],
    newDatasetName?: string,
    resolveAmbiguous?: AmbiguousShipResolver,
  ): Promise<{ success: number; excluded: string[] } | null> => {
    const rawNames = csvContent
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s)

    const shipByBannerId = new Map<number, Ship>()
    const nameToShip = new Map<string, Ship>()
    for (const s of allShips) {
      shipByBannerId.set(s.bannerId, s)
      const key = normalizeShipName(s.name || '')
      if (!key) continue
      // 同名の形態が複数ある艦(宗谷 等)は、最も改装段階の低い形態を既定にする。
      const current = nameToShip.get(key)
      if (!current || s.updateLevel < current.updateLevel) nameToShip.set(key, s)
    }

    // 艦種の選択が必要な艦は、何隻目/全何隻かを出すために先に総数を数えておく。
    const ambiguousTotals = new Map<string, number>()
    for (const name of rawNames) {
      const key = normalizeShipName(name)
      if (getAmbiguousBannerIds(key)) ambiguousTotals.set(key, (ambiguousTotals.get(key) || 0) + 1)
    }
    const ambiguousSeen = new Map<string, number>()

    const shipVariantsByOrig = new Map<number, number[]>()
    const unmatchedCounts = new Map<string, number>()
    let successCount = 0

    for (const name of rawNames) {
      const key = normalizeShipName(name)
      let ship: Ship | undefined

      const bannerIds = getAmbiguousBannerIds(key)
      if (bannerIds && resolveAmbiguous) {
        const candidates = bannerIds
          .map((id) => shipByBannerId.get(id))
          .filter((s): s is Ship => !!s)
        if (candidates.length > 1) {
          // 複数所持なら1隻ずつ艦種を選んでもらう
          const index = (ambiguousSeen.get(key) || 0) + 1
          ambiguousSeen.set(key, index)
          const chosen = await resolveAmbiguous({
            name,
            index,
            total: ambiguousTotals.get(key) || 1,
            candidates,
          })
          if (chosen === null) return null
          ship = shipByBannerId.get(chosen)
        }
      }

      if (!ship) ship = nameToShip.get(key)

      if (ship) {
        const list = shipVariantsByOrig.get(ship.spGroupId) || []
        list.push(ship.bannerId)
        shipVariantsByOrig.set(ship.spGroupId, list)
        successCount++
      } else {
        unmatchedCounts.set(name, (unmatchedCounts.get(name) || 0) + 1)
      }
    }

    const excluded: string[] = []
    unmatchedCounts.forEach((count, name) => excluded.push(`${name} (${count}隻)`))

    const batch: UserShip[] = []
    for (const [orig, variants] of shipVariantsByOrig) {
      for (let i = 0; i < variants.length; i++) {
        batch.push({
          orig,
          shipIndex: i,
          variantId: variants[i],
          lv: 99,
          st: [0, 0, 0, 0, 0, 0, 0],
          exp: [0, 0, 0],
          ex: 0,
          sp: [],
        })
      }
    }

    // 削除・書き込み(新規ならデータセット作成も)を 1 トランザクションで行う。
    await serialized(async () => {
      await runBeforeChange()
      if (mode === 'new') {
        const name = newDatasetName || `CSV Import ${new Date().toLocaleString()}`
        const newDataset = newDatasetRecord(name)
        await replaceDatasetData(
          newDataset.id,
          { userShips: batch },
          ['userShips', 'tagManagement'],
          { createDataset: newDataset, activate: true },
        )
        datasets.value.push(newDataset)
        activeDatasetId.value = newDataset.id
      } else {
        await replaceDatasetData(await getActiveDatasetId(), { userShips: batch }, [
          'userShips',
          'tagManagement',
        ])
      }
      markDatasetChanged()
    })

    return { success: successCount, excluded }
  }

  return {
    datasets,
    activeDatasetId,
    datasetRevision,
    onBeforeDatasetChange,
    loadDatasets,
    addDataset,
    deleteDataset,
    switchDataset,
    renameDataset,
    importDataset,
    exportDataset,
    importShipCsv,
  }
})

import { defineStore, storeToRefs } from 'pinia'
import { useTagManagement } from '@/composables/useTagManagement'
import { useUiStore } from './uiStore'
import { useShipListStore } from './shipListStore'
import { useDatasetStore } from './datasetStore'

// 札の割り当てと札定義(選択中イベント分)を1か所で持つ。
// useTagManagement はここで1回だけ呼ぶ(選択イベントは uiStore、艦一覧は shipListStore から)。
// データセットが切り替わったら(datasetStore の datasetRevision)割り当てを読み直す。
export const useTagStore = defineStore('tag', () => {
  const { selectedEventId } = storeToRefs(useUiStore())
  const { expandedShips } = storeToRefs(useShipListStore())
  const datasetStore = useDatasetStore()
  const { datasetRevision } = storeToRefs(datasetStore)
  const { tagManagementData, stageOptions, stageTagMap, tagMap, updateTagManagement, flushPendingSaves } =
    useTagManagement(selectedEventId, expandedShips, datasetRevision)
  // 未保存の札の編集は、データセットを切り替える前に今のデータセットへ書き出す。
  datasetStore.onBeforeDatasetChange(flushPendingSaves)

  return { tagManagementData, stageOptions, stageTagMap, tagMap, updateTagManagement, flushPendingSaves }
})

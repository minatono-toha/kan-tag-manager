import { defineStore, storeToRefs } from 'pinia'
import { useTagManagement } from '@/composables/useTagManagement'
import { useUiStore } from './uiStore'
import { useShipListStore } from './shipListStore'

// 札の割り当てと札定義(選択中イベント分)を1か所で持つ。
// useTagManagement はここで1回だけ呼ぶ(選択イベントは uiStore、艦一覧は shipListStore から)。
export const useTagStore = defineStore('tag', () => {
  const { selectedEventId } = storeToRefs(useUiStore())
  const { expandedShips } = storeToRefs(useShipListStore())
  const { tagManagementData, stageOptions, stageTagMap, tagMap, updateTagManagement } =
    useTagManagement(selectedEventId, expandedShips)

  return { tagManagementData, stageOptions, stageTagMap, tagMap, updateTagManagement }
})

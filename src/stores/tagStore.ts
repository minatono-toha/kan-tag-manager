import { defineStore, storeToRefs } from 'pinia'
import { useShips } from '@/composables/useShips'
import { useTagManagement } from '@/composables/useTagManagement'
import { useUiStore } from './uiStore'

// 札の割り当てと札定義(選択中イベント分)を1か所で持つ。
// useTagManagement はここで1回だけ呼ぶ(選択イベントは uiStore、艦一覧は useShips から)。
export const useTagStore = defineStore('tag', () => {
  const { selectedEventId } = storeToRefs(useUiStore())
  const { expandedShips } = useShips()
  const { tagManagementData, stageOptions, stageTagMap, tagMap, updateTagManagement } =
    useTagManagement(selectedEventId, expandedShips)

  return { tagManagementData, stageOptions, stageTagMap, tagMap, updateTagManagement }
})

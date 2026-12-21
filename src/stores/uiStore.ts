import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AttackSortMode } from '@/types/ui'

const MOBILE_NOTICE_WIDTH = 768
const MOBILE_NOTICE_KEY = 'mobile-notice-dismissed'

// 画面の表示状態(どのイベント・どの表示モードか)を持つ。
// テーマは useTheme が持つのでここには置かない。
export const useUiStore = defineStore('ui', () => {
  const selectedEventId = ref<number | null>(null)
  const shipListDisplayMode = ref<'detail' | 'nameOnly'>('nameOnly')
  const showUnownedShips = ref(true)
  // 制御札管理の表示切替はコメント欄の出し入れのみ(既定は非表示)
  const tagManageShowComment = ref(false)
  const attackSortByMode = ref<AttackSortMode>('area')
  const attackIsAllExpanded = ref(false)

  // 小画面向けPC推奨バナー(セッション中に一度閉じたら再表示しない)
  const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : MOBILE_NOTICE_WIDTH)
  const mobileNoticeDismissed = ref(sessionStorage.getItem(MOBILE_NOTICE_KEY) === '1')
  const showMobileNotice = computed(
    () => windowWidth.value < MOBILE_NOTICE_WIDTH && !mobileNoticeDismissed.value,
  )
  const dismissMobileNotice = () => {
    mobileNoticeDismissed.value = true
    sessionStorage.setItem(MOBILE_NOTICE_KEY, '1')
  }
  const setWindowWidth = (width: number) => {
    windowWidth.value = width
  }

  const toggleAttackSortMode = () => {
    attackSortByMode.value = attackSortByMode.value === 'area' ? 'tag' : 'area'
  }
  const toggleAttackAllExpanded = () => {
    attackIsAllExpanded.value = !attackIsAllExpanded.value
  }

  return {
    selectedEventId,
    shipListDisplayMode,
    showUnownedShips,
    tagManageShowComment,
    attackSortByMode,
    attackIsAllExpanded,
    windowWidth,
    mobileNoticeDismissed,
    showMobileNotice,
    dismissMobileNotice,
    setWindowWidth,
    toggleAttackSortMode,
    toggleAttackAllExpanded,
  }
})

import { computed, ref, type MaybeRefOrGetter, toValue } from 'vue'
import { uniqueAreasFromStages, parseStage } from '@/utils/stageUtils'
import { GIMMICK_STAGE } from '@/utils/gimmickTags'

export interface StageTagEntry {
  tagId: number
  tagName: string
  tagColor: string
}

export interface StageTagSelectorOptions {
  stageOptions: MaybeRefOrGetter<string[]>
  stageTagMap: MaybeRefOrGetter<Record<string, StageTagEntry[]>>
  /**
   * 海域の絞り込み方。'parse' は parseStage の area と完全一致(E-1 は E-10-1 を含まない)、
   * 'prefix' は startsWith(E-1 は E-10-1 も含む。モーダルの従来挙動)。
   */
  areaMatch?: 'parse' | 'prefix'
  /** 3段目(札)メニューを海域項目の右端からずらす px。表は -5(重ねる)、モーダルは +5。 */
  tagMenuOffsetX?: number
}

/**
 * 「海域(エリア) → 海域(ステージ) → 札」選択のうち、両コンポーネントで共通の
 * 選択肢計算と 3段目メニューのホバー状態・位置計算を提供する。
 * ポップアップの開閉やクリック処理は各コンポーネントの流儀が違うので持たない。
 */
export function useStageTagSelector(options: StageTagSelectorOptions) {
  const { areaMatch = 'parse', tagMenuOffsetX = -5 } = options

  const hoveredStage = ref<string | null>(null)
  const tagMenuPosition = ref({ x: 0, y: 0 })

  // 末尾の「ギミック用」は海域を持たず、札が直接並ぶ
  const uniqueAreas = computed(() => [
    ...uniqueAreasFromStages(toValue(options.stageOptions)),
    GIMMICK_STAGE,
  ])

  // eventmap に出てこない札(useTagManagement が擬似海域として詰めたもの)
  const gimmickTags = computed(() => toValue(options.stageTagMap)[GIMMICK_STAGE] || [])

  // stageOptions は compareStages 順で渡ってくるため、絞り込むだけで並び順は保たれる
  const stagesForArea = (area: string) =>
    toValue(options.stageOptions).filter((stage) =>
      areaMatch === 'prefix' ? stage.startsWith(area) : parseStage(stage).area === area,
    )

  const getTagsForStage = (stage: string) => toValue(options.stageTagMap)[stage] || []

  const hoverStage = (event: { currentTarget: EventTarget | null }, stage: string) => {
    hoveredStage.value = stage
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    tagMenuPosition.value = { x: rect.right + tagMenuOffsetX, y: rect.top }
  }

  const resetHover = () => {
    hoveredStage.value = null
  }

  return {
    hoveredStage,
    tagMenuPosition,
    uniqueAreas,
    gimmickTags,
    stagesForArea,
    getTagsForStage,
    hoverStage,
    resetHover,
  }
}

import { describe, it, expect } from 'vitest'
import { useStageTagSelector } from './useStageTagSelector'
import { formatTargetStage, parseTagFromTargetStage } from '@/utils/tagStage'
import { GIMMICK_STAGE } from '@/utils/gimmickTags'

const tag = { tagId: 1, tagName: 'A札', tagColor: '#fff' }
const stageOptions = ['E-1-1', 'E-1-2', 'E-10-1']
const stageTagMap = { 'E-1-1': [tag], [GIMMICK_STAGE]: [tag] }

const rectEvent = (right: number, top: number) => ({
  currentTarget: { getBoundingClientRect: () => ({ right, top }) } as unknown as EventTarget,
})

describe('useStageTagSelector', () => {
  it('areas に末尾のギミック用が付き、札を引ける', () => {
    const s = useStageTagSelector({ stageOptions, stageTagMap })
    expect(s.uniqueAreas.value.at(-1)).toBe(GIMMICK_STAGE)
    expect(s.gimmickTags.value).toEqual([tag])
    expect(s.getTagsForStage('E-1-1')).toEqual([tag])
    expect(s.getTagsForStage('E-1-2')).toEqual([])
  })

  it('areaMatch: parse は完全一致、prefix は前方一致', () => {
    const parse = useStageTagSelector({ stageOptions, stageTagMap })
    const prefix = useStageTagSelector({ stageOptions, stageTagMap, areaMatch: 'prefix' })
    expect(parse.stagesForArea('E-1')).toEqual(['E-1-1', 'E-1-2'])
    expect(prefix.stagesForArea('E-1')).toEqual(['E-1-1', 'E-1-2', 'E-10-1'])
  })

  it('hoverStage はオフセット付きで位置を決め、resetHover で戻る', () => {
    const a = useStageTagSelector({ stageOptions, stageTagMap })
    a.hoverStage(rectEvent(100, 20), 'E-1-1')
    expect(a.hoveredStage.value).toBe('E-1-1')
    expect(a.tagMenuPosition.value).toEqual({ x: 95, y: 20 })
    a.resetHover()
    expect(a.hoveredStage.value).toBeNull()
    const b = useStageTagSelector({ stageOptions, stageTagMap, tagMenuOffsetX: 5 })
    b.hoverStage(rectEvent(100, 20), 'E-1-1')
    expect(b.tagMenuPosition.value).toEqual({ x: 105, y: 20 })
  })

  it('getter を渡すと最新の props を参照する', () => {
    let opts = ['E-2-1']
    const s = useStageTagSelector({ stageOptions: () => opts, stageTagMap: () => ({}) })
    expect(s.stagesForArea('E-2')).toEqual(['E-2-1'])
    opts = ['E-2-1', 'E-2-2']
    expect(s.stagesForArea('E-2')).toEqual(['E-2-1', 'E-2-2'])
  })
})

describe('formatTargetStage', () => {
  it('parseTagFromTargetStage と往復できる', () => {
    expect(formatTargetStage('E-1-1')).toBe('E-1-1')
    const v = formatTargetStage('E-1-1', 'A札')
    expect(v).toBe('E-1-1 (A札)')
    expect(parseTagFromTargetStage(v)).toEqual({ stage: 'E-1-1', tagName: 'A札' })
  })
})

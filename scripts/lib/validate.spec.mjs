import { describe, it, expect } from 'vitest'
import { validateKeys } from './validate.mjs'
import { COLLECTIONS } from './collections.mjs'

describe('自然キーの検証', () => {
  it('問題が無ければ空', () => {
    expect(validateKeys('eventmap', [{ eventId: 1, mapId: 1 }, { eventId: 1, mapId: 2 }], ['eventId', 'mapId'])).toEqual([])
  })

  it('重複を検出する(Firestore に残っていた弥生の重複行の再現)', () => {
    const docs = [
      { eventId: 1, orig: 164, name: '弥生' },
      { eventId: 1, orig: 164, name: '弥生' },
    ]
    const errors = validateKeys('maintable', docs, COLLECTIONS.maintable.key)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('重複')
  })

  it('`a|b` は a が空なら b を使う(maintable の spGroupId → orig)', () => {
    const docs = [
      { eventId: 1, orig: 1, spGroupId: 1001 },
      { eventId: 1, orig: 1 }, // spGroupId 未設定 → orig=1
    ]
    expect(validateKeys('maintable', docs, COLLECTIONS.maintable.key)).toEqual([])
  })

  it('キーの空欄を検出する', () => {
    const errors = validateKeys('shiplist', [{ name: '大和' }], ['bannerId'])
    expect(errors).toEqual(['shiplist: 「大和」のキー bannerId が空欄'])
  })

  it('キーが未定義のコレクションは検証しない', () => {
    expect(validateKeys('qasheet', [{}, {}], [])).toEqual([])
  })
})

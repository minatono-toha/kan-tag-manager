import { describe, it, expect } from 'vitest'
import { ImportValidationError, type FleetAnalysisShip } from './jsonUtils'
import { parseFleetAnalysisJSON } from './fleetAnalysisParser'

const baseShip: FleetAnalysisShip = {
  id: 1,
  ship_id: 318,
  lv: 175,
  st: [0, 0, 0, 0, 0, 0, 0],
  exp: [0, 0, 0],
  area: 1,
  ex: 1,
  sp: [],
}

describe('parseFleetAnalysisJSON', () => {
  it('ゲーム由来のコード(ktm_assigned なし)を受け入れる', () => {
    const parsed = parseFleetAnalysisJSON(JSON.stringify([baseShip]))
    expect(parsed[0].ktm_assigned).toBeUndefined()
  })

  it('本アプリが生成した ktm_assigned を保持する', () => {
    const parsed = parseFleetAnalysisJSON(JSON.stringify([{ ...baseShip, ktm_assigned: false }]))
    expect(parsed[0].ktm_assigned).toBe(false)
    expect(parsed[0].area).toBe(1)
  })

  it('ktm_assigned の型が不正なら弾く', () => {
    expect(() =>
      parseFleetAnalysisJSON(JSON.stringify([{ ...baseShip, ktm_assigned: 1 }])),
    ).toThrow()
  })

  it('本アプリが生成した ktm_stage を保持する', () => {
    const parsed = parseFleetAnalysisJSON(JSON.stringify([{ ...baseShip, ktm_stage: 'E-4-3' }]))
    expect(parsed[0].ktm_stage).toBe('E-4-3')
  })

  it('ktm_stage の型が不正なら弾く', () => {
    expect(() => parseFleetAnalysisJSON(JSON.stringify([{ ...baseShip, ktm_stage: 4 }]))).toThrow()
  })
})

describe('parseFleetAnalysisJSON の検証(日本語エラー)', () => {
  const msg = (input: string) => {
    try {
      parseFleetAnalysisJSON(input)
    } catch (e) {
      expect(e).toBeInstanceOf(ImportValidationError)
      return (e as Error).message
    }
    throw new Error('エラーになるはず')
  }

  it('空配列は受け付ける', () => {
    expect(parseFleetAnalysisJSON('[]')).toEqual([])
  })

  it('余分なキーがあっても受け付ける', () => {
    expect(parseFleetAnalysisJSON(JSON.stringify([{ ...baseShip, foo: 'bar' }]))).toHaveLength(1)
  })

  it('JSON として壊れていれば止める', () => {
    expect(msg('[{')).toContain('JSON として読み込めません')
  })

  it('配列でなければ止める', () => {
    expect(msg('{"a":1}')).toContain('配列ではありません')
  })

  it('必須項目の欠けを指摘する', () => {
    const { lv: _lv, ...noLv } = baseShip
    void _lv
    expect(msg(JSON.stringify([baseShip, noLv]))).toContain('2 隻目に必須の項目 "lv"')
  })

  it('型違い(数値が文字列、配列の中身が文字列)を指摘する', () => {
    expect(msg(JSON.stringify([{ ...baseShip, lv: '175' }]))).toContain('1 隻目の項目 "lv"')
    expect(msg(JSON.stringify([{ ...baseShip, st: [0, 'a'] }]))).toContain('"st"')
  })

  it('要素がオブジェクトでなければ止める', () => {
    expect(msg('[1]')).toContain('オブジェクトではありません')
  })
})

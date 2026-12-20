import { describe, it, expect } from 'vitest'
import { convertSheet, toValue, parseTypeSpec, serialToDate, parseTimestampString } from './sheet-convert.mjs'

const TZ = 'Asia/Tokyo'

describe('シートの値の型変換(firebase-maintenance の export と同じ規則)', () => {
  it('number: 生の数値はそのまま、文字列は parseFloat、解釈できなければ出力しない', () => {
    expect(toValue(1.6068046464, 'number', TZ)).toBe(1.6068046464)
    expect(toValue('12', 'number', TZ)).toBe(12)
    expect(toValue('abc', 'number', TZ)).toBeUndefined()
  })

  it('空欄は項目ごと出力しない', () => {
    for (const t of ['string', 'number', 'boolean', 'timestamp', 'array', 'map']) {
      expect(toValue('', t, TZ)).toBeUndefined()
      expect(toValue(undefined, t, TZ)).toBeUndefined()
    }
  })

  it('boolean / array / map / string', () => {
    expect(toValue('TRUE', 'boolean', TZ)).toBe(true)
    expect(toValue(false, 'boolean', TZ)).toBe(false)
    expect(toValue('[1,2]', 'array', TZ)).toEqual([1, 2])
    expect(toValue('{"a":1}', 'map', TZ)).toEqual({ a: 1 })
    expect(toValue('{broken', 'map', TZ)).toBeUndefined()
    expect(toValue(123, 'string', TZ)).toBe('123')
  })

  it('timestamp: シリアル値はシートのタイムゾーンの壁時計として解釈し、ISO 文字列(UTC)にする', () => {
    // 46012 = 2025/12/21 00:00(シリアル値)。JST の 0時 = UTC の前日 15時
    expect(serialToDate(46012, TZ).toISOString()).toBe('2025-12-20T15:00:00.000Z')
    expect(toValue(46012, 'timestamp', TZ)).toBe('2025-12-20T15:00:00.000Z')
  })

  it('timestamp: 人が入力しがちな表記を受け付ける', () => {
    const expected = '2026-09-05T03:00:00.000Z' // JST 12:00
    expect(parseTimestampString('2026/09/05 12:00:00', TZ).toISOString()).toBe(expected)
    expect(parseTimestampString('2026-09-05 12:00', TZ).toISOString()).toBe(expected)
    expect(parseTimestampString('2026年9月5日 12時00分', TZ).toISOString()).toBe(expected)
    expect(parseTimestampString('2026-09-05T12:00:00+09:00', TZ).toISOString()).toBe(expected)
    expect(parseTimestampString('2026-09-05', TZ).toISOString()).toBe('2026-09-04T15:00:00.000Z')
  })

  it('型定義 `型:新しい名前` で項目名を変更する', () => {
    expect(parseTypeSpec('number', 'a')).toEqual({ type: 'number', name: 'a' })
    expect(parseTypeSpec('Number:b', 'a')).toEqual({ type: 'number', name: 'b' })
    expect(parseTypeSpec('number:', 'a')).toEqual({ type: 'number', name: 'a' })
  })
})

describe('タブ全体の変換', () => {
  const sheet = {
    headers: ['id', 'name', 'orig', 'mapId_1', 'old'],
    types: ['string', 'string', 'number', 'number', 'number:renamed'],
    // string 列は表示値、それ以外は生の値を使う
    formatted: [
      ['doc1', '001', '1', '1.61', '5'],
      [],
      ['', '弥生', '164', '', ''],
    ],
    raw: [
      ['doc1', 1, 1, 1.6068046464, 5],
      [],
      ['', '弥生', 164, '', ''],
    ],
  }

  it('id 列は _id にし、空行は読み飛ばし、空欄の項目は出さない', () => {
    const { docs, warnings } = convertSheet(sheet, TZ)
    expect(warnings).toEqual([])
    expect(docs).toEqual([
      { _id: 'doc1', name: '001', orig: 1, mapId_1: 1.6068046464, renamed: 5 },
      { name: '弥生', orig: 164 },
    ])
  })

  it('解釈できない値は警告し、その項目は出さない', () => {
    const { docs, warnings } = convertSheet(
      { headers: ['n'], types: ['number'], formatted: [['x']], raw: [['x']] },
      TZ,
    )
    expect(docs).toEqual([])
    expect(warnings).toEqual(['3行目「n」: number として解釈できない値 "x"'])
  })
})

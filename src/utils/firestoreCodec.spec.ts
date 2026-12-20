import { describe, it, expect } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { encodeDocs, decodeDocs } from './firestoreCodec'
import { formatDate } from './date'

describe('Firestore ドキュメントの保存用変換', () => {
  it('Timestamp を保存できる形にし、読み出し時に Timestamp へ戻す(入れ子・配列も)', () => {
    const ts = new Timestamp(1_780_000_000, 500)
    const docs = [
      { id: 'a', data: { name: '大和', releasedAt: ts, nested: { list: [ts, 1, 'x', null] } } },
    ]

    const encoded = encodeDocs(docs)
    // IndexedDB と同じ複製アルゴリズムで、クラスに依存しない値になっていること
    const cloned = structuredClone(encoded)
    const decoded = decodeDocs(cloned)

    expect(decoded[0].id).toBe('a')
    expect(decoded[0].data.name).toBe('大和')
    expect(decoded[0].data.releasedAt).toBeInstanceOf(Timestamp)
    expect(decoded[0].data.releasedAt.isEqual(ts)).toBe(true)
    expect(decoded[0].data.nested.list[0]).toBeInstanceOf(Timestamp)
    expect(decoded[0].data.nested.list.slice(1)).toEqual([1, 'x', null])
  })

  it('復元した Timestamp は既存の日付表示でそのまま使える', () => {
    const ts = Timestamp.fromDate(new Date(2026, 11, 20))
    const [doc] = decodeDocs(structuredClone(encodeDocs([{ id: 'e', data: { eventStart: ts } }])))
    expect(formatDate(doc.data.eventStart)).toBe('2026/12/20')
  })
})

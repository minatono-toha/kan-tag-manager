import { Timestamp, type DocumentData } from 'firebase/firestore'

// Firestore のドキュメントを IndexedDB に保存できる形へ変換する。
// Timestamp はそのまま保存するとクラスが失われ toDate() が使えなくなるため、
// 目印付きの値に置き換え、読み出し時に Timestamp へ戻す。

const TS_KEY = '__fsTimestamp'

export interface PlainDoc {
  id: string
  data: DocumentData
}

const encodeValue = (value: unknown): unknown => {
  if (value instanceof Timestamp) return { [TS_KEY]: [value.seconds, value.nanoseconds] }
  if (Array.isArray(value)) return value.map(encodeValue)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = encodeValue(v)
    return out
  }
  return value
}

const decodeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(decodeValue)
  if (value && typeof value === 'object') {
    const ts = (value as Record<string, unknown>)[TS_KEY]
    if (Array.isArray(ts) && ts.length === 2) return new Timestamp(ts[0], ts[1])
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = decodeValue(v)
    return out
  }
  return value
}

export const encodeDocs = (docs: PlainDoc[]): PlainDoc[] =>
  docs.map((d) => ({ id: d.id, data: encodeValue(d.data) as DocumentData }))

export const decodeDocs = (docs: PlainDoc[]): PlainDoc[] =>
  docs.map((d) => ({ id: d.id, data: decodeValue(d.data) as DocumentData }))

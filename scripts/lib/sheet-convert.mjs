// スプレッドシートの値 → サイト用データ(JSON) の変換。
// シートの形式は firebase-maintenance と同じ:
//   1行目 = 項目名(`id` はドキュメントID列で、データには含めない)
//   2行目 = 型(string / number / boolean / timestamp / array / map / null)。
//           `型:新しい名前` と書くと、その列は新しい名前の項目として出力する(項目名の変更)
//   3行目以降 = データ(すべて空の行は読み飛ばす)
// 変換規則は firebase-maintenance/index.js の export(toFirestoreValue)に合わせてある。
// 違いは timestamp を Firestore の Timestamp ではなく ISO 8601 文字列(UTC)で出す点だけ。

// ====== タイムゾーン ======
// Sheets のシリアル値/表示文字列は「シートのタイムゾーンでの壁時計」なので、
// UTC の実時刻へ変換するためにオフセットを都度求める。
function tzOffsetMinutes(date, tz) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const p = {}
  for (const part of dtf.formatToParts(date)) p[part.type] = part.value
  const hour = p.hour === '24' ? 0 : Number(p.hour)
  const asUTC = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), hour, Number(p.minute), Number(p.second))
  return Math.round((asUTC - (date.getTime() - date.getMilliseconds())) / 60000)
}

function zonedWallClockToDate(y, mo, d, h, mi, sec, tz) {
  const naive = Date.UTC(y, mo - 1, d, h, mi, sec)
  let ts = naive - tzOffsetMinutes(new Date(naive), tz) * 60000
  ts = naive - tzOffsetMinutes(new Date(ts), tz) * 60000 // 夏時間の境界の補正
  return new Date(ts)
}

// Sheets のシリアル値(1899-12-30 起点の日数) → Date
export function serialToDate(serial, tz) {
  const ms = Math.round(((Number(serial) - 25569) * 86400000) / 1000) * 1000
  const w = new Date(ms)
  return zonedWallClockToDate(
    w.getUTCFullYear(),
    w.getUTCMonth() + 1,
    w.getUTCDate(),
    w.getUTCHours(),
    w.getUTCMinutes(),
    w.getUTCSeconds(),
    tz,
  )
}

// 人が入力しがちな表記をなるべく受け付ける
export function parseTimestampString(raw, tz) {
  const s = String(raw).trim()
  if (!s) return null
  // タイムゾーン付きの ISO 形式はそのまま信用する
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) && /(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s)
    return Number.isNaN(d.getTime()) ? null : d
  }
  const norm = s
    .replace(/[年月]/g, '/')
    .replace(/日/g, ' ')
    .replace(/時/g, ':')
    .replace(/分/g, ':')
    .replace(/秒/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[/:-]+$/, '')
    .trim()
  const m = norm.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/)
  if (m) {
    return zonedWallClockToDate(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), tz)
  }
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

// セルの値(シリアル数値 / 文字列) → Date
export function coerceToDate(val, tz) {
  if (val === null || val === undefined || val === '') return null
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (Math.abs(val) < 1e6) return serialToDate(val, tz) // Sheets のシリアル値
    const d = new Date(val > 1e11 ? val : val * 1000) // epoch のミリ秒 / 秒
    return Number.isNaN(d.getTime()) ? null : d
  }
  return parseTimestampString(val, tz)
}

// ====== 型の変換 ======
/** 戻り値 undefined = その項目を出力しない(空欄・解釈できない値) */
export function toValue(val, type, tz) {
  if (val === '' || val === undefined || val === null) return undefined
  const t = (type || '').toLowerCase()
  if (t === 'string') return String(val)
  if (t === 'number') {
    const n = typeof val === 'number' ? val : parseFloat(String(val))
    return Number.isNaN(n) ? undefined : n
  }
  if (t === 'boolean') return String(val).toLowerCase() === 'true'
  if (t === 'timestamp') {
    const d = coerceToDate(val, tz)
    return d ? d.toISOString() : undefined
  }
  if (t === 'array') {
    if (Array.isArray(val)) return val
    try {
      const a = JSON.parse(val)
      return Array.isArray(a) ? a : undefined
    } catch {
      return undefined
    }
  }
  if (t === 'map') {
    try {
      const o = JSON.parse(val)
      return o && typeof o === 'object' && !Array.isArray(o) ? o : undefined
    } catch {
      return undefined
    }
  }
  if (t === 'null') return null
  return String(val)
}

/** 2行目の型定義 `型` または `型:新しい名前` を分解する */
export function parseTypeSpec(spec, header) {
  const raw = String(spec ?? '').trim()
  const i = raw.indexOf(':')
  if (i < 0) return { type: raw.toLowerCase(), name: header }
  const rename = raw.slice(i + 1).trim()
  return { type: raw.slice(0, i).trim().toLowerCase(), name: rename || header }
}

/**
 * 1つのタブを変換する。
 * @param {object} sheet
 * @param {unknown[]} sheet.headers 1行目
 * @param {unknown[]} sheet.types 2行目
 * @param {unknown[][]} sheet.formatted 3行目以降(表示値)。string 型の列に使う
 * @param {unknown[][]} sheet.raw 3行目以降(書式なしの生の値、日時はシリアル値)。それ以外の型に使う
 * @param {string} tz シートのタイムゾーン
 * @returns {{ docs: Record<string, unknown>[], warnings: string[] }}
 *   各ドキュメントは `_id`(id 列があれば)＋各項目。scripts/fetch-master.mjs の出力と同じ形。
 */
export function convertSheet({ headers, types, formatted, raw }, tz) {
  const warnings = []
  const cols = headers.map((h, i) => {
    const header = String(h ?? '').trim()
    return { header, ...parseTypeSpec(types[i], header) }
  })
  const docs = []
  const rowCount = Math.max(formatted.length, raw.length)
  for (let r = 0; r < rowCount; r++) {
    const fRow = formatted[r] ?? []
    const rRow = raw[r] ?? []
    const isEmpty = (v) => v === '' || v === undefined || v === null
    if (cols.every((_, i) => isEmpty(fRow[i]) && isEmpty(rRow[i]))) continue

    const doc = {}
    for (let i = 0; i < cols.length; i++) {
      const { header, type, name } = cols[i]
      if (!header) continue
      if (header === 'id') {
        const id = String(fRow[i] ?? rRow[i] ?? '').trim()
        if (id) doc._id = id
        continue
      }
      const cell = type === 'string' ? (isEmpty(fRow[i]) ? rRow[i] : fRow[i]) : isEmpty(rRow[i]) ? fRow[i] : rRow[i]
      const v = toValue(cell, type, tz)
      if (v === undefined && !isEmpty(cell)) {
        warnings.push(`${r + 3}行目「${header}」: ${type} として解釈できない値 ${JSON.stringify(cell)}`)
      }
      if (v !== undefined) doc[name] = v
    }
    if (Object.keys(doc).some((k) => k !== '_id')) docs.push(doc)
  }
  return { docs, warnings }
}

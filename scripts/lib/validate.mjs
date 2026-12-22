// サイト用データの検証。問題があればビルドを止める(公開中のサイトはそのまま残る)。

const isBlank = (v) => v === undefined || v === null || v === ''

/** キー定義の1要素を値にする。`a|b` は「a が空なら b」 */
export function keyPart(doc, part) {
  for (const field of part.split('|')) {
    if (!isBlank(doc[field])) return doc[field]
  }
  return undefined
}

/**
 * 自然キーが空欄でない・重複しないことを確かめる。
 * @returns {string[]} 問題の一覧(空なら問題なし)
 */
export function validateKeys(name, docs, key) {
  if (!key || key.length === 0) return []
  const errors = []
  const seen = new Map()
  docs.forEach((doc, i) => {
    const values = key.map((part) => keyPart(doc, part))
    const label = doc.name ?? doc._id ?? `${i + 1}件目`
    const blank = key.filter((_, j) => isBlank(values[j]))
    if (blank.length > 0) {
      errors.push(`${name}: 「${label}」のキー ${blank.join(', ')} が空欄`)
      return
    }
    const k = JSON.stringify(values)
    const prev = seen.get(k)
    if (prev) {
      errors.push(`${name}: キー ${key.join(' + ')} = ${values.join(' / ')} が重複(「${prev}」と「${label}」)`)
    } else {
      seen.set(k, label)
    }
  })
  return errors
}

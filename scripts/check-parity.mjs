// 移行期間用: スプレッドシートから作った JSON と、今の Firestore の内容が一致するかを確かめる(読み取りのみ)。
//   node scripts/pull-sheet.mjs --out out/sheet
//   node scripts/check-parity.mjs out/sheet
// Firestore を読む(全コレクションで約2,200件の読み取り)ので、何度も実行しないこと。
// Firestore の廃止(ROADMAP 第6章 段階2の6)とあわせて削除する。
import { initializeApp } from 'firebase/app'
import { getFirestore, collection, getDocs, Timestamp } from 'firebase/firestore'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { COLLECTIONS } from './lib/collections.mjs'

const sheetDir = resolve(process.argv[2] ?? 'out/sheet')

// src/firebase.ts と同じ公開設定(Firestore のルールは全件読み取り可)
const db = getFirestore(
  initializeApp({
    apiKey: 'AIzaSyBZnuw_hB2Z4e9OfQzkl_YXl_B1_EEVDv4',
    authDomain: 'kan-tag-manager-backend.firebaseapp.com',
    projectId: 'kan-tag-manager-backend',
  }),
)

const normalize = (v) => {
  if (v instanceof Timestamp) return v.toDate().toISOString()
  if (Array.isArray(v)) return v.map(normalize)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalize(x)]))
  return v
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const report = []
let diffTotal = 0
for (const name of Object.keys(COLLECTIONS)) {
  const sheet = JSON.parse(readFileSync(join(sheetDir, `${name}.json`), 'utf8'))
  const snap = await getDocs(collection(db, name))
  const fs = new Map(snap.docs.map((d) => [d.id, normalize(d.data())]))
  const lines = []

  const sheetIds = new Set()
  for (const doc of sheet) {
    const { _id, ...data } = doc
    if (!_id) {
      lines.push(`- シートの行に id が無い(Firestore と突き合わせできない): ${JSON.stringify(data).slice(0, 120)}`)
      continue
    }
    sheetIds.add(_id)
    const f = fs.get(_id)
    if (!f) {
      lines.push(`- シートにだけある: ${_id}`)
      continue
    }
    for (const k of new Set([...Object.keys(data), ...Object.keys(f)])) {
      if (!same(data[k], f[k])) {
        lines.push(`- ${_id}.${k}: シート=${JSON.stringify(data[k])} / Firestore=${JSON.stringify(f[k])}`)
      }
    }
  }
  for (const [id, f] of fs) {
    if (!sheetIds.has(id)) lines.push(`- Firestore にだけある: ${id} ${JSON.stringify(f).slice(0, 160)}`)
  }

  diffTotal += lines.length
  report.push(`## ${name}(シート ${sheet.length} 件 / Firestore ${fs.size} 件)`, '', ...(lines.length ? lines : ['一致']), '')
  console.log(`${name}: ${lines.length ? `差分 ${lines.length} 件` : '一致'}`)
}

const out = join(sheetDir, 'parity-report.md')
writeFileSync(out, `# シート と Firestore の突き合わせ\n\n${report.join('\n')}`)
console.log(`差分 合計 ${diffTotal} 件 → ${out}`)
process.exit(0)

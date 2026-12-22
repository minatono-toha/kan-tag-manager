// ルール定義から maintable の全セルを生成し、CSV / 検証レポートを出力する。
//   npm run data:pull                  # 先にマスタを取得(シートから)
//   node scripts/build-maintable.mjs 3 # eventId
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateMaintable } from './lib/maintable.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'out')
const eventId = Number(process.argv[2] ?? 3)

const rulesModule = await import(`../data/events/event${eventId}.rules.mjs`)
const readMaster = (n) => JSON.parse(readFileSync(join(ROOT, 'data', 'master', `${n}.json`), 'utf8'))
const shiplist = readMaster('shiplist')
const eventmap = readMaster('eventmap')
const maintable = readMaster('maintable')

const r = generateMaintable({ eventId, rulesModule, shiplist, eventmap, maintable })
const { warnings } = r

mkdirSync(OUT_DIR, { recursive: true })
// Excel で CSV を開いたままだと書き込めない。1ファイルの失敗で全体を止めない。
const write = (file, content) => {
  try {
    writeFileSync(join(OUT_DIR, file), content)
  } catch (e) {
    if (e.code !== 'EBUSY' && e.code !== 'EPERM') throw e
    warnings.push(`【出力できず】out/${file} がロックされている(Excel等で開いていないか)。他のファイルは更新済み`)
    console.error(`! out/${file} はロックされているためスキップした`)
  }
}
const csvCell = (v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
const toCsv = (rows) => '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'

write(`maintable_event${eventId}.csv`, toCsv(r.csvRows))
write(`maintable_event${eventId}.json`, JSON.stringify(r.docs, null, 1))
write('shiplist_patch.csv', toCsv(r.patch))
write('shiplist_patch.json', JSON.stringify(r.patchDocs, null, 1))
write('maintable_backfill.json', JSON.stringify(r.backfill, null, 1))
write('maintable_orphans.json', JSON.stringify(r.orphans, null, 1))
// report.md は最後に書く(ロック警告を含めるため、書き込み後に組み立てる)
write('report.md', r.buildReportLines().join('\n') + '\n')

console.log(`out/maintable_event${eventId}.csv  ${r.rowCount}行 x ${r.columnCount}列`)
console.log(`out/maintable_event${eventId}.json  Firestore投入用`)
console.log(`out/shiplist_patch.csv            ${r.patchCount}件`)
console.log(`out/maintable_backfill.json       ${r.backfillCount}件(過去イベントの分割行)`)
console.log(`out/report.md                     警告 ${warnings.length}件 / 展開確認 ${r.expansions.length}件`)

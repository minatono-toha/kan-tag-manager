// data/master/*.json(scripts/pull-sheet.mjs の出力)を検証し、サイトに同梱するデータを src/generated/data/ に書き出す。
// `npm run dev` / `npm run build` の前に自動で実行される(package.json の predev / prebuild)。
//
// 出力の形:
//   src/generated/data/<コレクション>.json                 … 全体で1つのもの(shiplist など)
//   src/generated/data/events/<eventId>/<コレクション>.json … イベントごとのもの(maintable など)
// 画面は import.meta.glob で必要なものだけ読み込む(src/utils/masterData.ts)。
// Vite がファイル名にハッシュを付けるので、データを更新すると利用者のブラウザでも確実に新しくなる。
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { COLLECTIONS } from './lib/collections.mjs'
import { validateKeys } from './lib/validate.mjs'
import { generateMaintable } from './lib/maintable.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const IN_DIR = join(ROOT, 'data', 'master')
const OUT_DIR = join(ROOT, 'src', 'generated', 'data')

const missing = Object.keys(COLLECTIONS).filter((n) => !existsSync(join(IN_DIR, `${n}.json`)))
if (missing.length > 0) {
  console.error(
    `[build-data] data/master に次のデータがありません: ${missing.join(', ')}\n` +
      '  先に `npm run data:pull`(スプレッドシートから取得)を実行してください。',
  )
  process.exit(1)
}

const errors = []
const outputs = new Map() // 出力先の相対パス → ドキュメントの配列

const data = {}
for (const name of Object.keys(COLLECTIONS)) {
  const docs = JSON.parse(readFileSync(join(IN_DIR, `${name}.json`), 'utf8'))
  if (!Array.isArray(docs)) errors.push(`${name}: 配列ではありません`)
  else data[name] = docs
}

// --- 特攻表(maintable)の生成 ---
// ルール定義(data/events/event<N>.rules.mjs)があるイベントは、シートの maintable タブではなく、
// ルール定義 ＋ シートの shiplist / eventmap から生成した値を使う(シートへの貼り付けは不要)。
// 生成で警告(艦名が引けない・該当艦なしのグループ等)が出たら、誤った倍率を出さないようビルドを止める。
const EVENTS_DIR = join(ROOT, 'data', 'events')
const ruleEvents = readdirSync(EVENTS_DIR)
  .map((f) => /^event(\d+)\.rules\.mjs$/.exec(f)?.[1])
  .filter(Boolean)
  .map(Number)
  .sort((a, b) => a - b)
if (data.maintable && data.shiplist && data.eventmap) {
  for (const eventId of ruleEvents) {
    const rulesModule = await import(pathToFileURL(join(EVENTS_DIR, `event${eventId}.rules.mjs`)).href)
    const { docs, warnings } = generateMaintable({
      eventId,
      rulesModule,
      shiplist: data.shiplist,
      eventmap: data.eventmap,
      maintable: data.maintable,
    })
    for (const w of warnings) errors.push(`maintable(eventId=${eventId} の生成): ${w}`)
    const sheetRows = data.maintable.filter((d) => d.eventId === eventId).length
    data.maintable = [...data.maintable.filter((d) => d.eventId !== eventId), ...docs]
    console.log(
      `[build-data] maintable(eventId=${eventId}): ルール定義から ${docs.length} 行を生成` +
        (sheetRows > 0 ? `(シートの ${sheetRows} 行は使っていません)` : ''),
    )
  }
}

for (const [name, def] of Object.entries(COLLECTIONS)) {
  const docs = data[name]
  if (!docs) continue
  errors.push(...validateKeys(name, docs, def.key))

  if (!def.byEvent) {
    outputs.set(`${name}.json`, docs)
    continue
  }
  const byEvent = new Map()
  for (const doc of docs) {
    if (typeof doc.eventId !== 'number') continue // キー検証で報告済み
    if (!byEvent.has(doc.eventId)) byEvent.set(doc.eventId, [])
    byEvent.get(doc.eventId).push(doc)
  }
  for (const [eventId, list] of byEvent) outputs.set(join('events', String(eventId), `${name}.json`), list)
}

if (errors.length > 0) {
  console.error(`[build-data] 検証で ${errors.length} 件の問題が見つかりました。シートを直してから再実行してください。`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

rmSync(OUT_DIR, { recursive: true, force: true })
for (const [rel, docs] of outputs) {
  const path = join(OUT_DIR, rel)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(docs))
}
// 公開するデータ全体(生成した特攻表を含む)。変更点の一覧(scripts/data-diff.mjs)が使う。画面には同梱しない
writeFileSync(join(ROOT, 'src', 'generated', 'snapshot.json'), JSON.stringify(data))
console.log(`[build-data] ${outputs.size} ファイルを書き出しました → src/generated/data`)

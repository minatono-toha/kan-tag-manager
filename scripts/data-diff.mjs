// 公開中のデータと、今回の data/master の差分を Markdown で出す(GitHub Actions の実行結果の画面に表示する)。
//   node scripts/data-diff.mjs --previous <前回のスナップショットのURL> --snapshot dist/data-snapshot.json
// --snapshot: 今回のデータを1ファイルにまとめて書き出す(次回の比較用に、サイトと一緒に公開する)。
// 差分は $GITHUB_STEP_SUMMARY があればそこへ、無ければ標準出力へ書く。
// 行の対応づけは自然キー(scripts/lib/collections.mjs)。キーが無いものは id 列で対応づける。
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { COLLECTIONS } from './lib/collections.mjs'
import { keyPart } from './lib/validate.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const { values: args } = parseArgs({ options: { previous: { type: 'string' }, snapshot: { type: 'string' } } })

const current = Object.fromEntries(
  Object.keys(COLLECTIONS).map((n) => [n, JSON.parse(readFileSync(join(ROOT, 'data', 'master', `${n}.json`), 'utf8'))]),
)

let previous = null
if (args.previous) {
  try {
    if (!/^https?:\/\//.test(args.previous)) {
      previous = JSON.parse(readFileSync(args.previous, 'utf8')) // 手元のファイル(確認用)
    } else {
      const res = await fetch(args.previous)
      if (res.ok) previous = await res.json()
      else console.warn(`前回のスナップショットを取得できませんでした(HTTP ${res.status})`)
    }
  } catch (error) {
    console.warn('前回のスナップショットを取得できませんでした:', error.message)
  }
}

const MAX_LINES = 30
const out = ['## データの変更点', '']
if (!previous) {
  out.push('前回のスナップショットが無いため、比較していません(初回の公開)。', '')
} else {
  let total = 0
  for (const [name, def] of Object.entries(COLLECTIONS)) {
    const keyOf = (doc) =>
      def.key.length > 0 ? def.key.map((p) => keyPart(doc, p)).join(' / ') : (doc._id ?? JSON.stringify(doc))
    const label = (doc) => (doc.name ? `${keyOf(doc)}(${doc.name})` : keyOf(doc))
    // id 列の値の違いは変更として扱わない
    const strip = (doc) => {
      const rest = { ...doc }
      delete rest._id
      return rest
    }
    const before = new Map((previous[name] ?? []).map((d) => [keyOf(d), d]))
    const after = new Map(current[name].map((d) => [keyOf(d), d]))
    const lines = []
    for (const [k, d] of after) {
      const old = before.get(k)
      if (!old) {
        lines.push(`- 追加: ${label(d)}`)
        continue
      }
      const a = strip(old)
      const b = strip(d)
      const changed = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
        (f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]),
      )
      if (changed.length > 0) {
        lines.push(`- 変更: ${label(d)} … ${changed.map((f) => `${f}: ${JSON.stringify(a[f])} → ${JSON.stringify(b[f])}`).join(', ')}`)
      }
    }
    for (const [k, d] of before) if (!after.has(k)) lines.push(`- 削除: ${label(d)}`)

    total += lines.length
    if (lines.length > 0) {
      out.push(`### ${name}(${lines.length} 件)`, '', ...lines.slice(0, MAX_LINES))
      if (lines.length > MAX_LINES) out.push(`- ほか ${lines.length - MAX_LINES} 件`)
      out.push('')
    }
  }
  if (total === 0) out.push('変更はありません。', '')
}

const markdown = out.join('\n')
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown + '\n')
else console.log(markdown)

if (args.snapshot) {
  mkdirSync(dirname(args.snapshot), { recursive: true })
  writeFileSync(args.snapshot, JSON.stringify(current))
}

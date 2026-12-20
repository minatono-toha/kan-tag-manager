// スプレッドシートを読み、サイト用のデータを data/master/<コレクション>.json に書き出す(読み取りのみ)。
//   SPREADSHEET_ID=... GOOGLE_APPLICATION_CREDENTIALS=<鍵のパス> node scripts/pull-sheet.mjs
//   node scripts/pull-sheet.mjs --out out/sheet --collections shiplist,maintable
//
// 認証は Google のアプリケーションのデフォルト認証情報(ADC)を使う。
//   手元: GOOGLE_APPLICATION_CREDENTIALS にサービスアカウントの鍵のパスを指定する
//   CI:   google-github-actions/auth が設定する
// 要求する権限は読み取り専用(spreadsheets.readonly)だけ。
// 出力の形は scripts/fetch-master.mjs(Firestore のダンプ)と同じなので、既存の生成スクリプトはそのまま使える。
import { GoogleAuth } from 'google-auth-library'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { convertSheet } from './lib/sheet-convert.mjs'
import { COLLECTIONS } from './lib/collections.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

const { values: args } = parseArgs({
  options: {
    out: { type: 'string', default: join('data', 'master') },
    collections: { type: 'string' },
  },
})
const OUT_DIR = resolve(ROOT, args.out)
const targets = args.collections ? args.collections.split(',').map((s) => s.trim()) : Object.keys(COLLECTIONS)

// エラーで止める。GitHub Actions では実行結果の画面(Annotations)にも出す(ログはログインしないと見られないため)
const fail = (message) => {
  console.error(message)
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=pull-sheet::${message.replace(/\n/g, '%0A')}`)
  process.exit(1)
}

const SPREADSHEET_ID = process.env.SPREADSHEET_ID?.trim()
if (!SPREADSHEET_ID) fail('環境変数 SPREADSHEET_ID がありません(GitHub Secrets の登録を確認してください)')

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] })
const client = await auth.getClient().catch((error) =>
  fail(`Google の認証情報が見つかりません: ${error.message}\n手元では gcloud auth application-default login か GOOGLE_APPLICATION_CREDENTIALS を設定してください。`),
)
// 権限エラーのときに、どのアカウントで・どのシートを読もうとしたかを示す(どちらも秘密情報ではない範囲で)
const credentials = await auth.getCredentials().catch(() => ({}))
const maskedId = `${SPREADSHEET_ID.slice(0, 6)}…${SPREADSHEET_ID.slice(-4)}(${SPREADSHEET_ID.length}文字)`
const whoami = `使用したサービスアカウント: ${credentials.client_email ?? '(不明)'} / SPREADSHEET_ID: ${maskedId}`
const API = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}`

// よくある失敗に、原因の見当を添える
const hint = (status, message) => {
  if (status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(message))
    return 'サービスアカウントの Google Cloud プロジェクトで Google Sheets API が有効になっていません。'
  if (status === 403) return 'シートがサービスアカウント(鍵の client_email)に共有されていない可能性があります。'
  if (status === 404) return 'SPREADSHEET_ID が正しくない可能性があります(URL の /d/ と /edit の間の文字列)。'
  if (status === 401) return '鍵(GCP_SA_KEY)が正しくないか、無効になっている可能性があります。'
  return ''
}
const get = async (url) => {
  try {
    return (await client.request({ url })).data
  } catch (error) {
    const status = error.response?.status
    const message = error.response?.data?.error?.message ?? error.message
    fail(`シートを読めませんでした(HTTP ${status ?? '-'}): ${message}\n${hint(status, message)}\n${whoami}`)
  }
}

const meta = await get(`${API}?fields=properties.timeZone,sheets.properties.title`)
const tz = meta.properties?.timeZone || 'Asia/Tokyo'
const titles = new Set((meta.sheets ?? []).map((s) => s.properties.title))

const missing = targets.filter((t) => !titles.has(t))
if (missing.length > 0) {
  fail(`シートにタブがありません: ${missing.join(', ')}(タブ名がコレクション名と一致しているか確認してください)`)
}

// 表示値(string 型の列用)と書式なしの生の値(それ以外の型用)をまとめて取る
const batchGet = async (extra) => {
  const params = new URLSearchParams(extra)
  for (const t of targets) params.append('ranges', `'${t.replace(/'/g, "''")}'`)
  return (await get(`${API}/values:batchGet?${params}`)).valueRanges
}
const [formattedRanges, rawRanges] = await Promise.all([
  batchGet({ valueRenderOption: 'FORMATTED_VALUE' }),
  batchGet({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' }),
])

mkdirSync(OUT_DIR, { recursive: true })
let warningCount = 0
targets.forEach((name, i) => {
  const formatted = formattedRanges[i].values ?? []
  const raw = rawRanges[i].values ?? []
  const [headers = [], types = []] = formatted
  const { docs, warnings } = convertSheet(
    { headers, types, formatted: formatted.slice(2), raw: raw.slice(2) },
    tz,
  )
  for (const w of warnings) console.warn(`[${name}] ${w}`)
  warningCount += warnings.length
  writeFileSync(join(OUT_DIR, `${name}.json`), JSON.stringify(docs, null, 1))
  console.log(`${name}: ${docs.length} 件`)
})
console.log(`→ ${OUT_DIR}${warningCount ? `(警告 ${warningCount} 件)` : ''}`)

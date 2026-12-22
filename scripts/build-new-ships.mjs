// 艦これ公式マスタ(api_start2)と シートの shiplist を突き合わせ、
// 新しく実装された形態(改装・新艦)を検出して shiplist への追加/更新用 CSV を出力する。
//
//   out\pull-kc-web.bat /nopause /quiet   # kc-web を最新化(START2.json とバナー画像)
//   npm run data:pull                       # shiplist を最新化(シートから)
//   node scripts/build-new-ships.mjs [START2.jsonのパス] [--check]
//
// 艦隊分析コードの ship_id は api_start2 の api_mst_ship.api_id そのもの(= shiplist.bannerId)。
// 公式マスタにあって shiplist に無い ID は、分析コードを取り込んでも艦として解決できないため、
// ここで漏れなく拾う。--check を付けると、更新対象があるとき終了コード 1 を返す(定期実行用)。
//
// 出力(out/):
//   shiplist_new.csv      新規形態。列順はシートと同じ(id 列は空 = export 時に新規ドキュメント)
//   shiplist_new.tsv      同じ内容のタブ区切り・ヘッダーなし。シート末尾の空行にそのまま貼る
//   shiplist_changes.csv  既存ドキュメントの変更(bannerId の誤り、新形態の追加で波及する ground_atk)
//   shiplist_new.json     同内容の機械可読版
//   new_ships_report.md   推定の根拠と要確認事項
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'out')
const args = process.argv.slice(2)
const CHECK = args.includes('--check')
const SRC = args.find((a) => !a.startsWith('--')) ?? 'd:/src/kc-web/public/START2.json'

const start2 = JSON.parse(readFileSync(SRC, 'utf8'))
const shiplist = JSON.parse(readFileSync(join(ROOT, 'data', 'master', 'shiplist.json'), 'utf8'))

const warnings = []
const warn = (msg) => warnings.push(msg)

// api_id 1500 以下が艦娘、1501 以降は深海棲艦。
const FRIEND_MAX = 1500
const mstShips = start2.api_mst_ship.filter((s) => s.api_id <= FRIEND_MAX)
const mstById = new Map(mstShips.map((s) => [s.api_id, s]))
const stypeById = new Map(start2.api_mst_stype.map((s) => [s.api_id, s]))
// 改装元: api_aftershipid が自分を指す形態(コンバート改装は双方向なので複数ありうる)
const prevOf = (id) => mstShips.filter((s) => Number(s.api_aftershipid) === id)

// 艦種(api_stype) → shiplist の艦種表記。既存データの多数決で決める(手書きの対応表を持たない)。
const stypeToSheet = new Map()
{
  const votes = new Map()
  for (const s of shiplist) {
    const m = mstById.get(s.bannerId)
    if (!m) continue
    const key = `${s.shipType}\t${s.shipTypeCategory}\t${s.filterId}`
    const v = votes.get(m.api_stype) ?? new Map()
    v.set(key, (v.get(key) ?? 0) + 1)
    votes.set(m.api_stype, v)
  }
  for (const [stype, v] of votes) {
    const [shipType, shipTypeCategory, filterId] = [...v].sort((a, b) => b[1] - a[1])[0][0].split('\t')
    stypeToSheet.set(stype, { shipType, shipTypeCategory, filterId: Number(filterId) })
  }
}
const SPEED = { 5: '低', 10: '高', 15: '高速+', 20: '最速' }

// ground_atk の値。1〜3 は今の形態で装備できる、4〜6 は改装すれば装備できる(3 + 解禁されるもの)。
const LABEL = [
  '-',
  '大発系のみ',
  '内火艇のみ',
  '大発系・内火艇OK',
  '(改造後)大発系のみ',
  '(改造後)内火艇のみ',
  '(改造後)大発系・内火艇OK',
]
const FUTURE_OFFSET = 3

// 対地装備の可否を公式マスタから引く。艦個別の装備可能種別(api_mst_equip_ship)があればそれが優先、
// 無ければ艦種の既定(api_mst_stype.api_equip_type)。既存の ground_atk とは 864形態中855形態で一致する。
// 種別単位の判定なので、「大発系のうち特定の装備だけ可」や補強増設のみ可は区別できない。
const EQ_BOAT = 24 // 上陸用舟艇
const EQ_TANK = 46 // 特型内火艇
const canEquip = (id, type) => {
  const own = start2.api_mst_equip_ship?.[id]
  if (own) return String(type) in own.api_equip_type
  return stypeById.get(mstById.get(id).api_stype)?.api_equip_type?.[type] === 1
}
const groundAtkFromMaster = (id) => (canEquip(id, EQ_BOAT) ? 1 : 0) + (canEquip(id, EQ_TANK) ? 2 : 0)

const hira2kata = (s) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
// wikiwiki の URL は括弧もエンコードされている(Glorious改(正規空母) など)
const wikiUrl = (name) =>
  'https://wikiwiki.jp/kancolle/' +
  encodeURIComponent(name.replace(/\s/g, '')).replace(/[()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
const normName = (s) => s.replace(/\s/g, '').toLowerCase()

// --- 1. 公式マスタとの突き合わせ ---
const sheetByBanner = new Map(shiplist.map((s) => [s.bannerId, s]))
const missing = mstShips.filter((m) => !sheetByBanner.has(m.api_id))
const orphans = shiplist.filter((s) => !mstById.has(s.bannerId))

// shiplist にあるが公式マスタに無い bannerId。同名の未登録形態があれば bannerId の誤りとみなす。
const changes = [] // { ship, field, before, after, reason }
const fixedBanner = new Map() // 旧bannerId -> 新bannerId
for (const s of orphans) {
  const hits = missing.filter((m) => normName(m.api_name) === normName(s.name))
  if (hits.length === 1) {
    changes.push({
      ship: s,
      field: 'bannerId',
      before: s.bannerId,
      after: hits[0].api_id,
      reason: `公式マスタに ${s.bannerId} が無く、同名の ${hits[0].api_id} が未登録`,
    })
    fixedBanner.set(s.bannerId, hits[0].api_id)
  } else {
    warn(`【公式マスタに無い】${s.name}(bannerId=${s.bannerId})。分析コードから解決できない。手で確認すること`)
  }
}
const fixedTargets = new Set(fixedBanner.values())

// 名前の表記揺れは報告のみ(Glorious 改(航) のように意図的に変えているものがある)
const nameDiffs = shiplist
  .filter((s) => mstById.has(s.bannerId) && normName(mstById.get(s.bannerId).api_name) !== normName(s.name))
  .map((s) => `${s.name}(${s.bannerId}) / 公式: ${mstById.get(s.bannerId).api_name}`)

// --- 2. 新規形態の行を組み立てる ---
// 改装元の行から系統情報(orig・艦型・国籍・特攻グループ)を引き継ぎ、
// 名前・艦種・速力・読みは公式マスタから取る。
const usedLibraryIds = new Set(shiplist.map((s) => s.libraryId))
const newRows = []
const notes = new Map() // bannerId -> 推定の根拠
// 改装元が同じ回で追加される場合(新艦の改など)に備え、改装元が先に揃うよう updateLevel の低い順に処理する
const queue = missing.filter((m) => !fixedTargets.has(m.api_id)).sort((a, b) => a.api_sortno - b.api_sortno)
// 公式マスタの ID で行を引く(bannerId を直す行は直した後の ID で引けるようにする)
const rowByBanner = (id) =>
  newRows.find((r) => r.bannerId === id) ?? shiplist.find((s) => (fixedBanner.get(s.bannerId) ?? s.bannerId) === id)

for (const m of queue) {
  const id = m.api_id
  const note = []
  const prevs = prevOf(id).map((p) => rowByBanner(p.api_id)).filter(Boolean)
  // コンバート改装(A⇔B)では改装元に自分より後の形態が混ざるため、updateLevel が最小のものを採る
  const prev = prevs.sort((a, b) => a.updateLevel - b.updateLevel)[0]
  const sheetType = stypeToSheet.get(m.api_stype)
  if (!sheetType) warn(`【艦種不明】${m.api_name}(${id}) の艦種 ${stypeById.get(m.api_stype)?.api_name} が shiplist に前例なし`)

  const row = {
    id: '',
    name: m.api_name,
    bannerId: id,
    libraryId: null,
    orig: prev ? prev.orig : id,
    spGroupId: prev?.spGroupId ?? null,
    updateLevel: prev ? prev.updateLevel + 1 : 0,
    filterId: sheetType?.filterId ?? null,
    shipType: sheetType?.shipType ?? '',
    shipTypeCategory: sheetType?.shipTypeCategory ?? '',
    class: prev?.class ?? '',
    nationality: prev?.nationality ?? '',
    speed: SPEED[m.api_soku] ?? '',
    ground_atk: null,
    wiki_url: wikiUrl(m.api_name),
    read_kana: m.api_yomi && m.api_yomi !== '-' ? m.api_yomi : '',
    read_kata: m.api_yomi && m.api_yomi !== '-' ? hira2kata(m.api_yomi) : '',
  }

  if (prev) {
    note.push(`改装元 ${prev.name}(${prev.bannerId}) から orig/class/nationality/spGroupId を継承`)
    if (prev.shipType !== row.shipType) note.push(`**艦種が変わる**: ${prev.shipType} → ${row.shipType}`)
    if (prev.speed !== row.speed) note.push(`速力が変わる: ${prev.speed} → ${row.speed}`)
    if (prev.spGroupId != null && prev.shipType !== row.shipType) {
      warn(`【特攻グループ要確認】${row.name}: 艦種が変わるのに改装元の spGroupId=${prev.spGroupId} を継承した(ship-meta.mjs の SP_GROUP_SPLITS を確認)`)
    }
  } else {
    note.push('改装元なし(新艦)。class・nationality は手で入れること')
    warn(`【新艦】${row.name}(${id}) は改装元が無い。class・nationality を手で埋め、ship-meta.mjs の国籍も確認すること`)
  }

  // 図鑑番号。1700番台以降の新形態は図鑑番号が実装順で飛ぶため、並び順が崩れないよう
  // 既存の流儀(○○改二補 = 10000 + 改装元の libraryId)で採番する。
  if (m.api_sortno < 1700) {
    row.libraryId = m.api_sortno
  } else if (prev) {
    let lib = 10000 + prev.libraryId
    while (usedLibraryIds.has(lib)) lib += 1000
    row.libraryId = lib
    note.push(`libraryId: 図鑑番号 ${m.api_sortno} の代わりに 10000+改装元(${prev.libraryId})`)
  } else {
    row.libraryId = m.api_sortno
  }
  if (usedLibraryIds.has(row.libraryId)) warn(`【libraryId 重複】${row.name} の ${row.libraryId} は既存と重複`)
  usedLibraryIds.add(row.libraryId)

  if (!existsSync(join(ROOT, 'public', 'img', 'ship', 'banner', `${id}.png`))) {
    warn(`【バナー画像なし】public/img/ship/banner/${id}.png。pull-kc-web.bat を実行すること(kc-web 未対応ならしばらく待つ)`)
  }

  // 対地装備(今の形態で装備できるもの)は公式マスタから決める。4〜6 は下でまとめて決める。
  row.ground_atk = groundAtkFromMaster(id)

  newRows.push(row)
  notes.set(id, note)
}

// --- 3. 「改造後に装備できる」(4〜6)の波及 ---
// 新形態が装備できると、同じ系統(orig)で改装段階が手前の形態は「改装すれば装備できる」になる。
// 既存形態の値は Firestore の現在値を正とし(手で直した値を巻き戻さない)、
// 新形態を足す前後で 4〜6 の計算結果が変わった形態だけを変更対象にする。
const nowValue = (s) => {
  const v = s.ground_atk ?? 0
  return v >= 1 && v <= 3 ? v : 0
}
const futureValue = (ship, forms) => {
  const later = forms.filter((s) => s.updateLevel > ship.updateLevel && nowValue(s) !== 0)
  if (later.length === 0) return { value: 0, later }
  const unlocked = later.reduce((acc, s) => acc | nowValue(s), 0)
  // 「大発だけ解禁する改装」と「内火艇だけ解禁する別の改装」に分岐していると、OR で束ねた値は誤読されうる
  if (!later.some((s) => nowValue(s) === unlocked)) {
    warn(
      `【分岐改装で解禁が食い違う】${ship.name}(${ship.bannerId}): ` +
        later.map((s) => `${s.name}=${LABEL[nowValue(s)]}`).join(' / ') +
        ` → OR して ${LABEL[FUTURE_OFFSET + unlocked]} とした`,
    )
  }
  return { value: FUTURE_OFFSET + unlocked, later }
}
const existingForms = shiplist.map((s) => (fixedBanner.has(s.bannerId) ? { ...s, bannerId: fixedBanner.get(s.bannerId) } : s))
const allForms = [...existingForms, ...newRows]
for (const orig of new Set(newRows.map((r) => r.orig))) {
  const before = existingForms.filter((s) => s.orig === orig)
  const after = allForms.filter((s) => s.orig === orig)
  for (const ship of after) {
    if (nowValue(ship) !== 0) continue
    const isNew = newRows.includes(ship)
    const { value, later } = futureValue(ship, after)
    if (isNew) {
      ship.ground_atk = value
      if (value) notes.get(ship.bannerId).push(`ground_atk: 改装後に解禁(${later.map((s) => s.name).join('/')})`)
      continue
    }
    const prevValue = futureValue(ship, before).value
    if (value === prevValue) continue
    const orgShip = shiplist.find((s) => s._id === ship._id)
    if ((orgShip.ground_atk ?? 0) === value) continue
    changes.push({
      ship: orgShip,
      field: 'ground_atk',
      before: orgShip.ground_atk ?? '',
      after: value,
      reason: `${LABEL[orgShip.ground_atk ?? 0]} → ${LABEL[value]}(改装後に解禁: ${later.map((s) => s.name).join('/')})`,
    })
  }
}
for (const r of newRows) {
  if (r.ground_atk >= 1 && r.ground_atk <= 3) notes.get(r.bannerId).push(`ground_atk: 公式マスタの装備可能種別(${LABEL[r.ground_atk]})`)
  else if (r.ground_atk === 0) notes.get(r.bannerId).push('ground_atk: 公式マスタで装備不可')
}

// 参考: 既存形態で Firestore の値(今の形態)と公式マスタの判定が違うもの。今回の更新には含めない。
const masterDiffs = shiplist
  .filter((s) => mstById.has(s.bannerId))
  .map((s) => ({ s, now: nowValue(s), mst: groundAtkFromMaster(s.bannerId) }))
  .filter((d) => d.now !== d.mst)

// --- 出力 ---
mkdirSync(OUT_DIR, { recursive: true })
const write = (file, content) => {
  try {
    writeFileSync(join(OUT_DIR, file), content)
  } catch (e) {
    if (e.code !== 'EBUSY' && e.code !== 'EPERM') throw e
    console.error(`! out/${file} はロックされているためスキップした(Excel等で開いていないか)`)
  }
}
const csvCell = (v) => (v == null ? '' : typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'

// 列名は Firestore のフィールド名そのまま(シートのヘッダーと同じ)。id 列が空の行は export で新規作成される。
// 並び順はシートの列順に合わせる(そのまま貼り付けられるように)。read_romaji1/2 は空で出す。
const NEW_COLS = [
  'id', 'name', 'read_kana', 'read_kata', 'read_romaji1', 'read_romaji2', 'class', 'shipType',
  'shipTypeCategory', 'speed', 'filterId', 'bannerId', 'orig', 'libraryId', 'updateLevel', 'nationality',
  'ground_atk', 'spGroupId', 'wiki_url',
]
const newMatrix = newRows.map((r) => NEW_COLS.map((c) => r[c]))
write('shiplist_new.csv', toCsv([NEW_COLS, ...newMatrix]))
// シート貼り付け用。CSV のテキストを貼ると1行が1セルに入るため、タブ区切り・ヘッダーなしで出す。
write('shiplist_new.tsv', newMatrix.map((r) => r.map((v) => v ?? '').join('\t')).join('\r\n') + '\r\n')
write(
  'shiplist_changes.csv',
  toCsv([
    ['id', 'bannerId', '艦名', '項目', '現在値', '新しい値', '理由'],
    ...changes.map((c) => [c.ship._id, c.ship.bannerId, c.ship.name, c.field, c.before, c.after, c.reason]),
  ]),
)
write(
  'shiplist_new.json',
  JSON.stringify(
    {
      new: newRows,
      changes: changes.map((c) => ({ _id: c.ship._id, name: c.ship.name, [c.field]: c.after })),
    },
    null,
    1,
  ),
)

const report = [
  '# 新規形態の検出レポート',
  '',
  `- 公式マスタ: ${SRC}(艦娘 ${mstShips.length} 形態)`,
  `- shiplist: ${shiplist.length} 形態`,
  `- 新規形態: ${newRows.length} / 既存の変更: ${changes.length} / 警告: ${warnings.length}`,
  '',
  '## 新規形態(shiplist_new.csv)',
  '',
  ...(newRows.length
    ? [
        '| bannerId | 艦名 | 艦種 | updateLevel | libraryId | ground_atk | 推定の根拠 |',
        '|---|---|---|---|---|---|---|',
        ...newRows.map(
          (r) =>
            `| ${r.bannerId} | ${r.name} | ${r.shipType} | ${r.updateLevel} | ${r.libraryId} | ${r.ground_atk} (${LABEL[r.ground_atk]}) | ${notes.get(r.bannerId).join('<br>')} |`,
        ),
      ]
    : ['- なし']),
  '',
  '## 既存ドキュメントの変更(shiplist_changes.csv)',
  '',
  ...(changes.length
    ? [
        '| 艦 | 項目 | 現在値 | 新しい値 | 理由 |',
        '|---|---|---|---|---|',
        ...changes.map((c) => `| ${c.ship.name}(${c.ship.bannerId}) | ${c.field} | ${c.before} | ${c.after} | ${c.reason} |`),
      ]
    : ['- なし']),
  '',
  '## 警告',
  '',
  ...(warnings.length ? warnings.map((w) => `- ${w}`) : ['- なし']),
  '',
  '## 参考: 艦名が公式と違う形態(意図的なものもある)',
  '',
  ...(nameDiffs.length ? nameDiffs.map((d) => `- ${d}`) : ['- なし']),
  '',
  '## 参考: 既存形態の ground_atk(今の形態)と公式マスタの判定が違うもの',
  '',
  '今回の更新には含めていない。公式マスタは種別単位の判定なので、特定の装備だけ可・補強増設のみ可などで食い違う。',
  '',
  ...(masterDiffs.length
    ? masterDiffs.map((d) => `- ${d.s.name}(${d.s.bannerId}): Firestore ${LABEL[d.now]} / 公式マスタ ${LABEL[d.mst]}`)
    : ['- なし']),
]
write('new_ships_report.md', report.join('\n') + '\n')

console.log(`新規形態 ${newRows.length} / 既存の変更 ${changes.length} / 警告 ${warnings.length}`)
for (const r of newRows) console.log(`  + ${r.bannerId} ${r.name} (ground_atk=${r.ground_atk})`)
for (const c of changes) console.log(`  ~ ${c.ship.name}(${c.ship.bannerId}) ${c.field}: ${c.before} -> ${c.after}`)
for (const w of warnings) console.log(`  ! ${w}`)
console.log('out/shiplist_new.csv / out/shiplist_changes.csv / out/new_ships_report.md')

if (CHECK && (newRows.length || changes.length)) process.exit(1)

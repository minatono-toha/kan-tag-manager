import { z } from 'zod'

export interface FleetAnalysisShip {
  id: number // Unique ID (not used in our app)
  ship_id: number // Banner ID (equivalent to libraryId? No, it's bannerId which maps to ship master)
  lv: number
  st: number[] // Stats
  exp: number[]
  area: number // Tag ID
  ex: number
  sp: number[] // Special attack or something?
  // 本アプリ独自の拡張。艦隊分析コードの area だけでは「割当先を決めただけ」と
  // 「実際に札が付いている」を区別できないため、割当済みかどうかを別に持たせる。
  // ゲーム由来のコードには存在しないので、無い場合は area > 0 を割当済みとみなす。
  ktm_assigned?: boolean
  // 本アプリ独自の拡張。同じ札が複数の海域で使われるため area だけでは割当先の海域を
  // 特定できない。割当先の海域(例: "E-4-3")を保持する。無い場合は札から推測する。
  ktm_stage?: string
}

// Helper to convert array to JSON string nicely
export function generateFleetAnalysisJSON(ships: FleetAnalysisShip[]): string {
  return JSON.stringify(ships)
}

// 取り込みコードの検証エラー。message はそのまま利用者に見せてよい日本語。
export class ImportValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportValidationError'
  }
}

// 取り込むのは「艦隊分析コード」(ゲーム/外部ツールが出力する形式)で、本アプリ独自の ktm_* だけが拡張。
// 従来のパーサが受け付けていた範囲に合わせて緩めに書く(未知のキーは無視、数値の型は従来どおり number のみ)。
const numberArray = z.array(z.number())

const fleetAnalysisShipSchema = z.object({
  id: z.number(),
  ship_id: z.number(),
  lv: z.number(),
  st: numberArray,
  exp: numberArray,
  area: z.number(),
  ex: z.number(),
  sp: numberArray,
  ktm_assigned: z.boolean().optional(),
  ktm_stage: z.string().optional(),
})

function describeIssue(issue: z.core.$ZodIssue, parsed: unknown[]): string {
  const [index, field] = issue.path
  if (typeof index !== 'number') return 'データの形式が正しくありません。'
  const where = `${index + 1} 隻目`
  if (typeof field !== 'string') return `${where}のデータがオブジェクトではありません。`
  const entry = parsed[index] as Record<string, unknown>
  if (entry[field] === undefined) return `${where}に必須の項目 "${field}" がありません。`
  return `${where}の項目 "${field}" の値の型が正しくありません。`
}

export function parseFleetAnalysisJSON(json: string): FleetAnalysisShip[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch (e) {
    console.error('Failed to parse JSON', e)
    throw new ImportValidationError(
      'JSON として読み込めません。艦隊分析コードを最初から最後までコピーできているか確認してください。',
    )
  }

  if (!Array.isArray(parsed)) {
    throw new ImportValidationError(
      '艦隊分析コードの形式が正しくありません(艦の配列ではありません)。',
    )
  }
  const result = z.array(fleetAnalysisShipSchema).safeParse(parsed)
  if (!result.success) {
    console.error('Invalid fleet analysis code', result.error.issues)
    throw new ImportValidationError(
      `艦隊分析コードの形式が正しくありません。${describeIssue(result.error.issues[0], parsed)}`,
    )
  }
  return result.data
}

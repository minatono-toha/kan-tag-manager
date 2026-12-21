import { z } from 'zod'
import { ImportValidationError, type FleetAnalysisShip } from './jsonUtils'

// 艦隊分析コードの読み込みと検証。zod を使うので、取り込み時にだけ動的 import する。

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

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

// 取り込みコードの検証(zod)は fleetAnalysisParser.ts にある。
// zod を初回読み込みに含めないよう、取り込み時に動的 import する。

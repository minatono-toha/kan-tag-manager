import type { DBSchema } from 'idb'
import type { TagManagement, UserShip } from '@/types/interfaces'

// Ver.2.0 のブラウザ内保存(1つのデータベースに全データセットを入れる)のスキーマ。
export const DB_NAME = 'KanTagManager-v2'
export const DB_VERSION = 1

export interface DatasetRecord {
  id: string
  name: string
  createdAt: number
  // v1 から移行したデータセットの、元の DB 名。
  migratedFrom?: string
}

export type StoredUserShip = UserShip & { datasetId: string }
export type StoredTagManagement = TagManagement & { datasetId: string }

export interface MetaRecord {
  key: string
  value: unknown
}

export const META_ACTIVE_DATASET = 'activeDatasetId'
export const META_V1_MIGRATION = 'migrationFromV1'
// 利用者の設定(データセットによらない)。meta に `pref:<名前>` のキーで置く。
export const META_PREF_PREFIX = 'pref:'

export interface KanTagDB extends DBSchema {
  datasets: {
    key: string
    value: DatasetRecord
  }
  userShips: {
    key: [string, number, number]
    value: StoredUserShip
    indexes: { datasetId: string }
  }
  tagManagement: {
    key: [string, number, number, number]
    value: StoredTagManagement
    indexes: { datasetId: string; datasetId_eventId: [string, number] }
  }
  meta: {
    key: string
    value: MetaRecord
  }
}

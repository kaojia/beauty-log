export type ProductStatus = 'stock' | 'in_use' | 'finished'
export type ImageStatus = 'pending' | 'done' | 'failed' | 'manual'
export type Rating = 'repurchase' | 'ok' | 'never_again'
export type Slot = 'AM' | 'PM'

export interface Product {
  id: string
  name: string
  brand: string
  category: string
  size: string
  price: number | null
  source_url: string
  image: string | null
  image_status: ImageStatus | null
  status: ProductStatus
  purchased_at: string | null
  opened_at: string | null
  finished_at: string | null
  pao_months: number | null
  /** 保存期限（包裝上印的到期日，未開封也會過期） */
  expires_at?: string | null
  /** pao_months 是照商品標示填的（不會被「套用類別預設」覆蓋） */
  pao_from_spec?: boolean
  barcode: string
  rating: Rating | null
  reaction: boolean
  notes: string
  image_error?: string
  /** 評分 1–5 顆星，未評分為 undefined */
  stars?: number
  /** status 為 finished 時：true 表示過期丟掉（沒用完），不算進平均使用天數 */
  discarded?: boolean
  /** 使用心得，新的在前 */
  reviews?: Review[]
}

export interface Review {
  id: string
  date: string
  text: string
}

export interface Routine {
  id: string
  name: string
  slot: Slot
  product_ids: string[]
}

/** logs/2026-11.json：{ "2026-11-29": { "AM": [...], "PM": [...] } } */
export type DayLog = Partial<Record<Slot, string[]>>
export type MonthLog = Record<string, DayLog>

// 依使用順序排列；一個類別一天通常只用一樣，月曆可以依類別篩選
export const CATEGORIES = [
  '卸妝', '洗面乳', '化妝水', '棉片', '精華', '功效精華', '乳液', '乳霜', '眼霜',
  '防曬', '底妝', '定妝', '腮紅', '眉彩', '眼妝', '免膠假睫毛', '唇彩', '面膜', '身體保養', '洗髮護髮', '美妝工具', '其他',
] as const

export const CATEGORY_ICON: Record<string, string> = {
  卸妝: '🫧', 洗面乳: '🧼', 化妝水: '💧', 棉片: '🧻', 精華: '🧪', 功效精華: '⚗️', 乳液: '🥛', 乳霜: '🫙',
  眼霜: '👁️', 防曬: '☀️', 底妝: '🪞', 定妝: '☁️', 腮紅: '🌷', 眉彩: '✏️', 眼妝: '✨', 免膠假睫毛: '🪶',
  唇彩: '💄', 面膜: '🎭', 身體保養: '🧴', 洗髮護髮: '🫧', 美妝工具: '🪮', 其他: '📦',
}

/** 類別排序用：照 CATEGORIES 的順序，自訂類別排在後面 */
export function categoryRank(c: string): number {
  const i = (CATEGORIES as readonly string[]).indexOf(c)
  return i < 0 ? CATEGORIES.length : i
}

export const STATUS_LABEL: Record<ProductStatus, string> = {
  in_use: '使用中',
  stock: '囤貨',
  finished: '空瓶',
}

export const SLOT_LABEL: Record<Slot, string> = { AM: '早上', PM: '晚上' }

export const RATING_LABEL: Record<Rating, string> = { repurchase: '會回購', ok: '普通', never_again: '不再買' }

/** data/settings.json：跨裝置同步的設定 */
export interface AppSettings {
  /** 各類別開封後可用幾個月（沒設定就用 PAO_DEFAULT） */
  pao_defaults?: Record<string, number>
  /** 今日打卡的類別順序（拖曳排序後記下；沒列到的照預設順序排在後面） */
  category_order?: string[]
  /** 今日打卡的產品順序（類別內依這個順序；沒列到的排在後面） */
  product_order?: string[]
}

/** 開封後可用月數的預設值：一般保養品、彩妝多半 12 個月；液狀眼妝（睫毛膏、染眉膏）乾得快、容易滋生細菌，6 個月 */
export const PAO_DEFAULT: Record<string, number> = {
  卸妝: 12,
  洗面乳: 12,
  化妝水: 12,
  棉片: 6,
  精華: 12,
  功效精華: 12,
  乳液: 12,
  乳霜: 12,
  眼霜: 6,
  防曬: 12,
  底妝: 12,
  定妝: 12,
  腮紅: 12,
  眉彩: 12,
  眼妝: 6,
  免膠假睫毛: 6,
  唇彩: 12,
  面膜: 12,
  身體保養: 12,
  洗髮護髮: 12,
  美妝工具: 12,
  其他: 12,
}

/** 品名看得出是染眉膏、睫毛膏的，不管放在哪個類別都用這個月數 */
export const MASCARA_RE = /染眉膏|(?<!附)眉膏|眉毛膏|睫毛膏|mascara|browcara|brow lacquer/i
export const MASCARA_PAO = 6

/** 新增產品或換類別時，開封期限的預設月數 */
export function defaultPao(category: string, name: string, settings?: AppSettings): number {
  if (MASCARA_RE.test(name)) return settings?.pao_defaults?.['染眉膏・睫毛膏'] ?? MASCARA_PAO
  return settings?.pao_defaults?.[category] ?? PAO_DEFAULT[category] ?? 12
}

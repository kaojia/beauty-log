// 匯出 CSV：產品清單、打卡紀錄。加 BOM，Excel／Numbers 打開中文才不會亂碼
import { RATING_LABEL, STATUS_LABEL, type MonthLog, type Product } from './types'

function cell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
function toCsv(rows: unknown[][]): string {
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

export function productsCsv(products: Product[]): string {
  const head = ['id', '品牌', '品名', '類別', '狀態', '容量', '價格', '購買日', '開封日', '用完日', '過期丟掉', '開封後幾個月', '星等', '會再買嗎', '用了不舒服', '備註', '商品網址']
  return toCsv([
    head,
    ...products.map((p) => [
      p.id,
      p.brand,
      p.name,
      p.category,
      STATUS_LABEL[p.status],
      p.size,
      p.price,
      p.purchased_at,
      p.opened_at,
      p.finished_at,
      p.discarded ? '是' : '',
      p.pao_months,
      p.stars,
      p.rating ? RATING_LABEL[p.rating] : '',
      p.reaction ? '是' : '',
      p.notes,
      p.source_url,
    ]),
  ])
}

/** 一列一筆：日期、早／晚、產品 */
export function logsCsv(logs: Record<string, MonthLog>, products: Product[]): string {
  const byId = new Map(products.map((p) => [p.id, p]))
  const rows: unknown[][] = [['日期', '時段', '類別', '品牌', '品名', '產品 id']]
  const days = Object.values(logs).flatMap((m) => Object.entries(m)).sort((a, b) => a[0].localeCompare(b[0]))
  for (const [date, day] of days)
    for (const slot of ['AM', 'PM'] as const)
      for (const id of day[slot] ?? []) {
        const p = byId.get(id)
        rows.push([date, slot === 'AM' ? '早上' : '晚上', p?.category ?? '', p?.brand ?? '', p?.name ?? '（已刪除的產品）', id])
      }
  return toCsv(rows)
}

/** iPhone 主畫面 App 不一定能直接下載，能用分享選單就用分享（可存到「檔案」或傳給自己） */
export async function saveCsv(filename: string, text: string): Promise<void> {
  const file = new File([text], filename, { type: 'text/csv' })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try {
      await nav.share({ files: [file], title: filename })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

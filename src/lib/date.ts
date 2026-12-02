const pad = (n: number) => String(n).padStart(2, '0')

/** 本機時間的 YYYY-MM-DD */
export function ymd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function monthOf(date: string): string {
  return date.slice(0, 7)
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(s: string, n: number): string {
  const d = parseYmd(s)
  d.setDate(d.getDate() + n)
  return ymd(d)
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000)
}

/** 開封日 + PAO 月數 = 到期日 */
export function paoExpiry(opened: string, months: number): string {
  const d = parseYmd(opened)
  d.setMonth(d.getMonth() + months)
  return ymd(d)
}

/** 實際該用完的日子：開封後期限、保存期限，取比較早的那個 */
export function useBy(p: { opened_at: string | null; pao_months: number | null; expires_at?: string | null }): string | null {
  const pao = p.opened_at && p.pao_months ? paoExpiry(p.opened_at, p.pao_months) : null
  const exp = p.expires_at || null
  if (pao && exp) return pao < exp ? pao : exp
  return pao ?? exp
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六']
export function prettyDate(s: string): string {
  const d = parseYmd(s)
  return `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`
}

/** 依目前時間預設早上／晚上：15:00 前算早上 */
export function defaultSlot(now: Date = new Date()): 'AM' | 'PM' {
  return now.getHours() < 15 ? 'AM' : 'PM'
}

export function newProductId(): string {
  const r = Math.random().toString(36).slice(2, 6).padEnd(4, '0')
  return `p_${ymd().replace(/-/g, '')}_${r}`
}

/** 從品名找容量，例如「50ml」「4.5g」「100 片」；和 scripts/fetch_images.py 的 find_size 同一套規則 */
export function guessSize(text: string): string {
  const re = /(?<![\w.])(\d+(?:\.\d+)?)\s*(ml|mL|ML|g|G|公克|毫升|片|P|pcs)(?![A-Za-z])/g
  const unitMap: Record<string, string> = { mL: 'ml', ML: 'ml', 毫升: 'ml', G: 'g', 公克: 'g', P: ' 片', pcs: ' 片', 片: ' 片' }
  for (const m of text.matchAll(re)) {
    const unit = unitMap[m[2]] ?? m[2]
    if (unit === ' 片' && Number(m[1]) < 5) continue
    return `${m[1]}${unit}`
  }
  return ''
}

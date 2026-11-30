/** 依類別的心得問題：每題有幾個快速選項，也可以自己補一句 */
export interface ReviewQuestion {
  q: string
  options?: string[]
  placeholder?: string
}

const LEVEL3 = (a: string, b: string, c: string) => [a, b, c]

const LIP: ReviewQuestion[] = [
  { q: '顯色', options: LEVEL3('淡', '剛好', '濃') },
  { q: '質地', options: ['乾', '剛好', '滋潤', '黏'] },
  { q: '持久', options: LEVEL3('很快掉', '普通', '很持久') },
  { q: '沾杯', options: LEVEL3('會', '一點點', '不會') },
  { q: '適合場合', placeholder: '上班、約會、日常…' },
]

const CHEEK: ReviewQuestion[] = [
  { q: '顯色', options: LEVEL3('淡', '剛好', '濃') },
  { q: '好推開', options: LEVEL3('難推', '普通', '很好推') },
  { q: '持久', options: LEVEL3('很快掉', '普通', '很持久') },
  { q: '搭配', placeholder: '跟哪支唇彩、眼妝搭' },
]

const BROW: ReviewQuestion[] = [
  { q: '顏色合髮色', options: LEVEL3('不合', '還可以', '很合') },
  { q: '結塊', options: ['會', '不會'] },
  { q: '防汗', options: LEVEL3('會掉', '普通', '不會掉') },
  { q: '好卸', options: LEVEL3('難卸', '普通', '好卸') },
]

const EYE: ReviewQuestion[] = [
  { q: '顯色', options: LEVEL3('淡', '剛好', '濃') },
  { q: '持久', options: LEVEL3('很快掉', '普通', '很持久') },
  { q: '暈染', options: ['會', '不會'] },
  { q: '好卸', options: LEVEL3('難卸', '普通', '好卸') },
]

const BASE: ReviewQuestion[] = [
  { q: '遮瑕', options: LEVEL3('低', '中', '高') },
  { q: '妝感', options: ['霧面', '自然', '光澤'] },
  { q: '持久', options: LEVEL3('很快掉', '普通', '很持久') },
  { q: '脫妝狀況', placeholder: '出油、卡紋、斑駁…' },
]

const SKIN: ReviewQuestion[] = [
  { q: '質地', placeholder: '清爽、濃稠、像水…' },
  { q: '吸收', options: LEVEL3('慢', '普通', '快') },
  { q: '用了之後', placeholder: '保濕、痘痘、暗沉的變化' },
  { q: '刺激', options: ['有', '沒有'] },
]

const COMMON: ReviewQuestion[] = [
  { q: '會回購嗎', options: ['會', '還好', '不會'] },
  { q: '推薦給誰', placeholder: '乾肌、新手、通勤…' },
  { q: '跟哪支比', placeholder: '比 ○○ 更好／更差在…' },
]

const BY_CATEGORY: Record<string, ReviewQuestion[]> = {
  唇彩: LIP,
  腮紅: CHEEK,
  眉彩: BROW,
  眼妝: EYE,
  底妝: BASE,
  防曬: SKIN,
  卸妝: SKIN,
  洗面乳: SKIN,
  化妝水: SKIN,
  棉片: SKIN,
  精華: SKIN,
  功效精華: SKIN,
  乳液: SKIN,
  乳霜: SKIN,
  眼霜: SKIN,
  面膜: SKIN,
  身體保養: SKIN,
  洗髮護髮: SKIN,
}

/** 染眉膏雖然放在眉彩，問題一樣適用；沒有對應類別就只問通用題 */
export function reviewQuestions(category: string): ReviewQuestion[] {
  return [...(BY_CATEGORY[category] ?? []), ...COMMON]
}

export interface ReviewSummaryRow {
  q: string
  /** 由舊到新，每次的回答與日期；相同回答連續出現只留第一次 */
  history: { date: string; answer: string }[]
}

/** 把多則心得依題目彙整：每題看最新回答與變化，其他自由文字另外列 */
export function summarizeReviews(
  qs: ReviewQuestion[],
  reviews: { date: string; id: string; text: string }[],
): { rows: ReviewSummaryRow[]; others: { date: string; text: string }[] } {
  const known = new Set(qs.map((x) => x.q))
  const map = new Map<string, ReviewSummaryRow>()
  const others: { date: string; text: string }[] = []
  const sorted = [...reviews].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  for (const r of sorted) {
    const free: string[] = []
    for (const line of r.text.split('\n')) {
      const m = line.match(/^(.+?)：(.+)$/)
      if (m && known.has(m[1])) {
        const row = map.get(m[1]) ?? { q: m[1], history: [] }
        const last = row.history[row.history.length - 1]
        if (!last || last.answer !== m[2].trim()) row.history.push({ date: r.date, answer: m[2].trim() })
        map.set(m[1], row)
      } else if (line.trim()) free.push(line.trim())
    }
    if (free.length) others.push({ date: r.date, text: free.join('\n') })
  }
  const rows = qs.map((x) => map.get(x.q)).filter((x): x is ReviewSummaryRow => !!x)
  return { rows, others }
}

/** 把每題的選項與補充合成一則文字心得，例如「顯色：剛好，冬天偏乾」 */
export function composeReview(qs: ReviewQuestion[], picks: Record<string, string>, extras: Record<string, string>, free: string): string {
  const lines = qs
    .map(({ q }) => {
      const parts = [picks[q], extras[q]?.trim()].filter(Boolean)
      return parts.length ? `${q}：${parts.join('，')}` : ''
    })
    .filter(Boolean)
  const f = free.trim()
  if (f) lines.push(f)
  return lines.join('\n')
}

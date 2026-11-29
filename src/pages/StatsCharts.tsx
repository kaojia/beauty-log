// 統計頁的圖表：打卡熱力圖、使用排行、類別頻率、唇彩腮紅輪替、開封期限時間軸
import { useMemo, useState, type ReactNode } from 'react'
import { ProductImage } from '../components/ui'
import { addDays, daysBetween, paoExpiry, parseYmd } from '../lib/date'
import { go } from '../lib/route'
import { CATEGORY_ICON, categoryRank, type MonthLog, type Product } from '../lib/types'

const H2 = 'text-sm font-bold text-stone-500 dark:text-stone-400'

/** 所有月份的打卡攤平成 date → { AM, PM } */
export function flattenLogs(logs: Record<string, MonthLog>) {
  const out: Record<string, { AM: string[]; PM: string[] }> = {}
  for (const m of Object.values(logs))
    for (const [d, v] of Object.entries(m)) out[d] = { AM: v.AM ?? [], PM: v.PM ?? [] }
  return out
}
type Flat = ReturnType<typeof flattenLogs>

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={H2}>{title}</h2>
        {hint && <span className="text-xs text-stone-400">{hint}</span>}
      </div>
      {children}
    </section>
  )
}

/* ---------- 1. 打卡熱力圖 ---------- */

const HEAT = ['bg-stone-100 dark:bg-white/5', 'bg-rose-100 dark:bg-rose-900/50', 'bg-rose-200 dark:bg-rose-800/70', 'bg-rose-300 dark:bg-rose-700', 'bg-rose-500 dark:bg-rose-500']

function monthLabel(cols: string[][], i: number) {
  const hasFirst = (c?: string[]) => c?.find((d) => d.endsWith('-01'))
  const first = hasFirst(cols[i])
  if (first) return `${Number(first.slice(5, 7))}月`
  // 第一欄補上月份，但下兩欄就換月的話會擠在一起，就不標
  return i === 0 && !hasFirst(cols[1]) && !hasFirst(cols[2]) ? `${Number(cols[0][0].slice(5, 7))}月` : ''
}

export function Heatmap({ flat, today }: { flat: Flat; today: string }) {
  const WEEKS = 20
  // 從「這週日往前 WEEKS 週」開始，一欄一週（日→六）
  const start = addDays(today, -parseYmd(today).getDay() - (WEEKS - 1) * 7)
  const cols = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)))
  const level = (d: string) => {
    const v = flat[d]
    if (!v) return 0
    const n = (v.AM.length ? 1 : 0) + (v.PM.length ? 1 : 0) // 早晚各算一次
    const items = v.AM.length + v.PM.length
    return n === 0 ? 0 : n === 1 ? (items >= 4 ? 2 : 1) : items >= 8 ? 4 : 3
  }
  const last30 = Array.from({ length: 30 }, (_, i) => addDays(today, -i))
  const am = last30.filter((d) => flat[d]?.AM.length).length
  const pm = last30.filter((d) => flat[d]?.PM.length).length

  return (
    <Section title="🗓️ 打卡紀錄" hint={`近 30 天：早上 ${am} 天、晚上 ${pm} 天`}>
      <div className="card overflow-x-auto p-3">
        <div className="flex gap-[3px]">
          {cols.map((col, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              {/* 每月第一週標月份 */}
              <div className="h-3 w-3.5 overflow-visible whitespace-nowrap text-[9px] leading-3 text-stone-400">
                {monthLabel(cols, i)}
              </div>
              {col.map((d) => (
                <button
                  key={d}
                  title={d}
                  disabled={d > today}
                  onClick={() => go(`/today?date=${d}`)}
                  className={`h-3.5 w-3.5 rounded-[3px] ${d > today ? 'opacity-0' : HEAT[level(d)]} ${d === today ? 'ring-1 ring-rose-500' : ''}`}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-stone-400">
          沒打卡
          {HEAT.map((c, i) => (
            <span key={i} className={`h-2.5 w-2.5 rounded-[2px] ${c}`} />
          ))}
          早晚都有
        </div>
      </div>
    </Section>
  )
}

/* ---------- 2. 使用次數排行 ---------- */

export function TopUsed({ flat, today, products }: { flat: Flat; today: string; products: Product[] }) {
  const rows = useMemo(() => {
    const count = new Map<string, number>()
    for (let i = 0; i < 30; i++) {
      const v = flat[addDays(today, -i)]
      if (!v) continue
      for (const id of [...v.AM, ...v.PM]) count.set(id, (count.get(id) ?? 0) + 1)
    }
    const byId = new Map(products.map((p) => [p.id, p]))
    return [...count.entries()]
      .filter(([id]) => byId.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([id, n]) => ({ p: byId.get(id)!, n }))
  }, [flat, today, products])
  const max = rows[0]?.n ?? 1

  return (
    <Section title="🏆 最常用的產品" hint="近 30 天，早晚各算一次">
      {rows.length === 0 ? (
        <p className="card px-4 py-3 text-sm text-stone-400">近 30 天還沒有打卡紀錄。</p>
      ) : (
        <ul className="card space-y-2 p-3">
          {rows.map(({ p, n }) => (
            <li key={p.id}>
              <button onClick={() => go(`/products/${p.id}`)} className="flex w-full items-center gap-2 text-left">
                <ProductImage product={p} className="h-8 w-8 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs">
                    <span className="text-stone-400">{p.brand}</span> {p.name}
                  </div>
                  <div className="mt-0.5 h-2 rounded-full bg-stone-100 dark:bg-white/10">
                    <div className="h-2 rounded-full bg-rose-400" style={{ width: `${(n / max) * 100}%` }} />
                  </div>
                </div>
                <span className="w-8 shrink-0 text-right text-sm font-bold">{n}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/* ---------- 3. 類別使用頻率 ---------- */

export function CategoryFreq({ flat, today, products }: { flat: Flat; today: string; products: Product[] }) {
  const DAYS = 28
  const rows = useMemo(() => {
    const cat = new Map(products.map((p) => [p.id, p.category]))
    const days = new Map<string, number>()
    for (let i = 0; i < DAYS; i++) {
      const v = flat[addDays(today, -i)]
      if (!v) continue
      const cats = new Set([...v.AM, ...v.PM].map((id) => cat.get(id)).filter(Boolean) as string[])
      cats.forEach((c) => days.set(c, (days.get(c) ?? 0) + 1))
    }
    return [...days.entries()]
      .map(([c, n]) => ({ c, perWeek: (n / DAYS) * 7 }))
      .sort((a, b) => categoryRank(a.c) - categoryRank(b.c))
  }, [flat, today, products])

  return (
    <Section title="📊 各類別一週用幾天" hint="近 4 週平均">
      {rows.length === 0 ? (
        <p className="card px-4 py-3 text-sm text-stone-400">近 4 週還沒有打卡紀錄。</p>
      ) : (
        <ul className="card space-y-1.5 p-3">
          {rows.map(({ c, perWeek }) => (
            <li key={c} className="flex items-center gap-2 text-xs">
              <span className="w-20 shrink-0 truncate">
                {CATEGORY_ICON[c] ?? '📦'} {c}
              </span>
              {/* 7 格，一格一天 */}
              <div className="flex flex-1 gap-0.5">
                {Array.from({ length: 7 }, (_, i) => (
                  <div key={i} className="relative h-3 flex-1 overflow-hidden rounded-sm bg-stone-100 dark:bg-white/10">
                    <div className="absolute inset-y-0 left-0 bg-rose-400" style={{ width: `${Math.max(0, Math.min(1, perWeek - i)) * 100}%` }} />
                  </div>
                ))}
              </div>
              <span className="w-12 shrink-0 text-right font-bold">{perWeek.toFixed(1)} 天</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/* ---------- 4. 唇彩／腮紅輪替 ---------- */

export function Rotation({ flat, today, products }: { flat: Flat; today: string; products: Product[] }) {
  const [cat, setCat] = useState<'唇彩' | '腮紅'>('唇彩')
  const rows = useMemo(() => {
    const last = new Map<string, string>()
    for (const [d, v] of Object.entries(flat))
      for (const id of [...v.AM, ...v.PM]) if (!last.has(id) || last.get(id)! < d) last.set(id, d)
    return products
      .filter((p) => p.status === 'in_use' && p.category === cat)
      .map((p) => {
        const d = last.get(p.id)
        return { p, idle: d ? daysBetween(d, today) : null }
      })
      // 從沒打卡的排最前面，再來是冷落最久的
      .sort((a, b) => (b.idle ?? 1e9) - (a.idle ?? 1e9))
  }, [flat, today, products, cat])

  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 12)
  const label = (idle: number | null) => (idle === null ? '還沒打卡過' : idle === 0 ? '今天' : `${idle} 天前`)
  const tone = (idle: number | null) =>
    idle === null || idle >= 30 ? 'text-stone-400' : idle >= 14 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-ink dark:text-rose-300'

  return (
    <Section title="💄 輪替狀況" hint="上次用是什麼時候">
      <div className="seg">
        {(['唇彩', '腮紅'] as const).map((c) => (
          <button key={c} aria-pressed={cat === c} onClick={() => (setCat(c), setAll(false))}>
            {CATEGORY_ICON[c]} {c}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="card px-4 py-3 text-sm text-stone-400">沒有使用中的{cat}。</p>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {shown.map(({ p, idle }) => (
            <button key={p.id} onClick={() => go(`/products/${p.id}`)} className="card overflow-hidden text-center">
              <ProductImage product={p} className={`aspect-square w-full ${idle === null || idle >= 30 ? 'opacity-60' : ''}`} />
              <div className={`py-1 text-[11px] font-semibold ${tone(idle)}`}>{label(idle)}</div>
            </button>
          ))}
        </div>
      )}
      {rows.length > 12 && (
        <button className="w-full text-center text-xs text-stone-400" onClick={() => setAll(!all)}>
          {all ? '收起 ▴' : `顯示全部 ${rows.length} 個 ▾`}
        </button>
      )}
    </Section>
  )
}

/* ---------- 5. 開封期限時間軸 ---------- */

export function PaoTimeline({ products, today }: { products: Product[]; today: string }) {
  const [all, setAll] = useState(false)
  const rows = useMemo(
    () =>
      products
        .filter((p) => p.status === 'in_use' && p.opened_at && p.pao_months)
        .map((p) => {
          const end = paoExpiry(p.opened_at!, p.pao_months!)
          const total = Math.max(1, daysBetween(p.opened_at!, end))
          return { p, end, left: daysBetween(today, end), used: Math.min(1, Math.max(0, daysBetween(p.opened_at!, today) / total)) }
        })
        .sort((a, b) => a.left - b.left),
    [products, today],
  )
  const shown = all ? rows : rows.slice(0, 8)
  const color = (left: number) => (left < 0 ? 'bg-red-500' : left <= 30 ? 'bg-amber-500' : left <= 90 ? 'bg-amber-300' : 'bg-emerald-400')
  const missing = products.filter((p) => p.status === 'in_use' && !p.opened_at).length

  return (
    <Section title="⏰ 開封期限" hint={missing ? `${missing} 個沒填開封日` : undefined}>
      {rows.length === 0 ? (
        <p className="card px-4 py-3 text-sm text-stone-400">使用中的產品填了開封日，這裡就會出現期限。</p>
      ) : (
        <div className="card space-y-2.5 p-3">
          {shown.map(({ p, end, left, used }) => (
            <button key={p.id} onClick={() => go(`/products/${p.id}`)} className="block w-full text-left">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">
                  <span className="text-stone-400">{p.brand}</span> {p.name}
                </span>
                <span className={`shrink-0 font-bold ${left < 0 ? 'text-red-500' : left <= 30 ? 'text-amber-600 dark:text-amber-400' : 'text-stone-500'}`}>
                  {left < 0 ? `過期 ${-left} 天` : `剩 ${left} 天`}
                </span>
              </div>
              <div className="relative mt-1 h-2 rounded-full bg-stone-100 dark:bg-white/10">
                <div className={`h-2 rounded-full ${color(left)}`} style={{ width: `${used * 100}%` }} />
              </div>
              <div className="mt-0.5 flex justify-between text-[10px] text-stone-400">
                <span>{p.opened_at!.slice(2).replace(/-/g, '/')} 開封</span>
                <span>{end.slice(2).replace(/-/g, '/')} 到期</span>
              </div>
            </button>
          ))}
          {rows.length > 8 && (
            <button className="w-full pt-1 text-center text-xs text-stone-400" onClick={() => setAll(!all)}>
              {all ? '收起 ▴' : `顯示全部 ${rows.length} 個 ▾`}
            </button>
          )}
        </div>
      )}
    </Section>
  )
}

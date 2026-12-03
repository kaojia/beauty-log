import { addDays, daysBetween, parseYmd, useBy } from '../lib/date'
import type { Product } from '../lib/types'

/** 某產品每天用在哪個時段：{ '2026-11-30': { AM: true, PM: false } } */
export type ProductDays = Record<string, { AM: boolean; PM: boolean }>

const fmt = (d: string) => d.slice(2).replace(/-/g, '/')

/** 1. 壽命條：開封 → 今天（或用完）→ 到期 */
function LifeBar({ p, today }: { p: Product; today: string }) {
  const deadline = useBy(p)
  const finished = p.status === 'finished'

  // 囤貨只有保存期限
  if (!p.opened_at) {
    if (!p.expires_at) return null
    const left = daysBetween(today, p.expires_at)
    return (
      <div className="text-sm">
        <div className="mb-1 flex justify-between text-xs text-stone-400">
          <span>還沒開封</span>
          <span>保存期限 {fmt(p.expires_at)}</span>
        </div>
        <p className={left < 0 ? 'text-red-500' : left < 90 ? 'text-amber-600' : ''}>
          {left < 0 ? `已過保存期限 ${-left} 天` : `離保存期限還有 ${left} 天`}
        </p>
      </div>
    )
  }

  const end = finished ? p.finished_at ?? today : today
  const used = daysBetween(p.opened_at, end) + (finished ? 0 : 1)
  const total = deadline ? Math.max(1, daysBetween(p.opened_at, deadline)) : null
  const pct = total ? Math.min(100, (used / total) * 100) : null
  const left = deadline ? daysBetween(end, deadline) : null
  const tone =
    left === null ? 'bg-rose-300' : left < 0 ? 'bg-red-500' : left <= 30 ? 'bg-amber-500' : left <= 90 ? 'bg-amber-300' : 'bg-emerald-400'

  return (
    <div className="text-sm">
      <div className="mb-1 flex justify-between text-xs text-stone-400">
        <span>開封 {fmt(p.opened_at)}</span>
        {deadline && <span>到期 {fmt(deadline)}</span>}
      </div>
      <div className="relative h-3 overflow-hidden rounded-full bg-stone-100 dark:bg-white/10">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct ?? 100}%` }} />
      </div>
      <p className="mt-1.5">
        {finished ? (
          <>
            用了 <b>{used}</b> 天{p.discarded ? '後丟掉' : '用完'}
            {left !== null && (left >= 0 ? `，比期限早 ${left} 天` : `，超過期限 ${-left} 天`)}
          </>
        ) : (
          <>
            第 <b>{used}</b> 天
            {total && `／共 ${total} 天（${Math.round(pct!)}%）`}
            {left !== null && (
              <span className={left < 0 ? 'text-red-500' : left <= 30 ? 'text-amber-600' : 'text-stone-400'}>
                {left < 0 ? `・已過期 ${-left} 天` : `・剩 ${left} 天`}
              </span>
            )}
          </>
        )}
      </p>
    </div>
  )
}

const CELL = ['bg-stone-100 dark:bg-white/5', 'bg-rose-200 dark:bg-rose-800/70', 'bg-rose-500']

/** 2. 使用日曆：一欄一週，看哪幾天有用、早上還是晚上 */
function UseGrid({ p, days, today }: { p: Product; days: ProductDays; today: string }) {
  const dates = Object.keys(days).sort()
  if (!dates.length) return <p className="text-sm text-stone-400">還沒有打卡紀錄</p>

  const last = p.status === 'finished' && p.finished_at ? p.finished_at : today
  const first = [p.opened_at, dates[0]].filter(Boolean).sort()[0]!
  // 最多顯示 26 週，從結束那週往回推
  const endSun = addDays(last, 6 - parseYmd(last).getDay())
  let weeks = Math.ceil((daysBetween(first, endSun) + 1) / 7)
  weeks = Math.min(26, Math.max(weeks, 8))
  const start = addDays(endSun, -(weeks * 7) + 1)
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)))
  const level = (d: string) => (days[d] ? (days[d].AM ? 1 : 0) + (days[d].PM ? 1 : 0) : 0)

  const am = dates.filter((d) => days[d].AM).length
  const pm = dates.filter((d) => days[d].PM).length
  const span = Math.max(1, daysBetween(first, last) + 1)
  const perWeek = ((am + pm) / span) * 7

  return (
    <div>
      <div className="overflow-x-auto">
        <div className="flex gap-[3px]">
          {cols.map((col, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              <div className="h-3 whitespace-nowrap text-[9px] leading-3 text-stone-400">
                {col.find((d) => d.endsWith('-01')) ? `${Number(col.find((d) => d.endsWith('-01'))!.slice(5, 7))}月` : ''}
              </div>
              {col.map((d) => (
                <div
                  key={d}
                  title={d}
                  className={`h-3.5 w-3.5 rounded-[3px] ${d > last ? 'opacity-0' : CELL[level(d)]} ${d === today ? 'ring-1 ring-rose-500' : ''}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
        <span>
          用了 {dates.length} 天・平均每週 {perWeek.toFixed(1)} 次
          {am + pm > 0 && `・${am >= pm ? '多在早上' : '多在晚上'}（早 ${am}／晚 ${pm}）`}
        </span>
        <span className="flex items-center gap-2 text-[10px] text-stone-400">
          {['沒用', '早或晚', '早晚'].map((t, i) => (
            <span key={t} className="flex items-center gap-1">
              <span className={`h-2.5 w-2.5 rounded-[2px] ${CELL[i]}`} />
              {t}
            </span>
          ))}
        </span>
      </div>
    </div>
  )
}

export function UsageTimeline({ p, days, today, loading }: { p: Product; days: ProductDays; today: string; loading: boolean }) {
  const hasLife = !!p.opened_at || !!p.expires_at
  if (!hasLife && !Object.keys(days).length && p.status === 'stock') return null
  return (
    <section className="card space-y-4 p-4">
      <h3 className="font-bold">使用時間</h3>
      {hasLife && <LifeBar p={p} today={today} />}
      {loading && !Object.keys(days).length ? <p className="text-sm text-stone-400">載入紀錄中…</p> : <UseGrid p={p} days={days} today={today} />}
    </section>
  )
}

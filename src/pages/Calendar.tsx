import { useEffect, useMemo, useState } from 'react'
import { PageHeader, ProductImage, Sheet } from '../components/ui'
import { addMonths, monthOf, prettyDate, ymd } from '../lib/date'
import { go } from '../lib/route'
import { loadMonth, useStore } from '../lib/store'
import { SLOT_LABEL, type DayLog, type Product, type Slot } from '../lib/types'

const WEEK = ['日', '一', '二', '三', '四', '五', '六']
const MAX_THUMBS = 4

function idsOf(day: DayLog | undefined): string[] {
  if (!day) return []
  return Array.from(new Set([...(day.AM ?? []), ...(day.PM ?? [])]))
}

export default function CalendarPage() {
  const s = useStore()
  const today = ymd()
  const [month, setMonth] = useState(monthOf(today))
  const [selected, setSelected] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    void loadMonth(month)
  }, [month])

  const byId = useMemo(() => new Map(s.products.map((p) => [p.id, p])), [s.products])
  const log = s.logs[month] ?? {}

  const cells = useMemo(() => {
    const [y, m] = month.split('-').map(Number)
    const first = new Date(y, m - 1, 1).getDay()
    const days = new Date(y, m, 0).getDate()
    const out: (string | null)[] = Array(first).fill(null)
    for (let d = 1; d <= days; d++) out.push(`${month}-${String(d).padStart(2, '0')}`)
    while (out.length % 7) out.push(null)
    return out
  }, [month])

  const filterCount = filter ? Object.values(log).filter((d) => idsOf(d).includes(filter)).length : 0
  const [y, m] = month.split('-').map(Number)

  // 篩選選單：所有產品，使用中的排前面
  const options = useMemo(
    () =>
      [...s.products].sort((a, b) => {
        const rank = (p: Product) => (p.status === 'in_use' ? 0 : p.status === 'stock' ? 1 : 2)
        return rank(a) - rank(b) || a.name.localeCompare(b.name, 'zh-Hant')
      }),
    [s.products],
  )

  return (
    <>
      <PageHeader title="月曆" />
      <div className="space-y-3 px-4">
        <div className="flex items-center justify-between">
          <button className="btn btn-ghost px-3" onClick={() => setMonth(addMonths(month, -1))} aria-label="上個月">
            ‹
          </button>
          <button className="text-lg font-bold" onClick={() => setMonth(monthOf(today))}>
            {y} 年 {m} 月
          </button>
          <button className="btn btn-ghost px-3" onClick={() => setMonth(addMonths(month, 1))} aria-label="下個月">
            ›
          </button>
        </div>

        <select className="field py-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">全部產品</option>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {[p.brand, p.name].filter(Boolean).join(' ')}
            </option>
          ))}
        </select>
        {filter && (
          <p className="text-center text-sm text-stone-500">
            本月用了 <b className="text-rose-ink dark:text-rose-300">{filterCount}</b> 天
          </p>
        )}

        <div className="card p-2">
          <div className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-stone-400">
            {WEEK.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((date, i) => {
              if (!date) return <div key={i} />
              const ids = idsOf(log[date])
              const hit = filter ? ids.includes(filter) : false
              const dim = filter && !hit
              // 超過 4 個：顯示 3 張縮圖 + 「+N」格
              const shown = filter ? (hit ? [filter] : []) : ids.length > MAX_THUMBS ? ids.slice(0, MAX_THUMBS - 1) : ids
              const more = filter ? 0 : ids.length - shown.length
              return (
                <button
                  key={date}
                  onClick={() => setSelected(date)}
                  className={`flex aspect-[3/4] flex-col rounded-lg p-0.5 text-left transition ${
                    hit ? 'bg-rose-ink/15 ring-2 ring-rose-ink dark:ring-rose-300' : 'bg-stone-50 dark:bg-white/5'
                  } ${dim ? 'opacity-40' : ''} ${date === today ? 'outline outline-2 outline-stone-400' : ''}`}
                >
                  <span className={`px-0.5 text-[11px] font-semibold ${date > today ? 'text-stone-300 dark:text-stone-600' : ''}`}>
                    {Number(date.slice(8))}
                  </span>
                  {shown.length > 0 && (
                    <div className="mt-auto grid grid-cols-2 gap-px">
                      {shown.map((id) => (
                        <ProductImage key={id} product={byId.get(id)} className="aspect-square w-full rounded-[3px]" />
                      ))}
                      {more > 0 && (
                        <span className="flex aspect-square w-full items-center justify-center rounded-[3px] bg-stone-200 text-[10px] font-bold text-stone-600 dark:bg-white/15 dark:text-stone-200">
                          +{more}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <Sheet open={!!selected} onClose={() => setSelected(null)} title={selected ? prettyDate(selected) : ''}>
        {selected && (
          <div className="space-y-4">
            {(['AM', 'PM'] as Slot[]).map((slot) => {
              const ids = log[selected]?.[slot] ?? []
              return (
                <section key={slot}>
                  <h3 className="mb-2 text-sm font-semibold text-stone-500">
                    {slot === 'AM' ? '☀︎' : '☾'} {SLOT_LABEL[slot]}（{ids.length}）
                  </h3>
                  {ids.length === 0 ? (
                    <p className="text-sm text-stone-400">沒有記錄</p>
                  ) : (
                    <ul className="space-y-2">
                      {ids.map((id) => {
                        const p = byId.get(id)
                        return (
                          <li key={id} className="flex items-center gap-3">
                            <ProductImage product={p} className="h-11 w-11 shrink-0 rounded-lg" />
                            <div className="min-w-0">
                              <div className="truncate text-xs text-stone-400">{p?.brand}</div>
                              <div className="truncate text-sm font-medium">{p?.name ?? '（已刪除的產品）'}</div>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              )
            })}
            {selected <= today && (
              <button
                className="btn btn-soft w-full py-3"
                onClick={() => go(selected === today ? '/today' : `/today?date=${selected}`)}
              >
                編輯這一天
              </button>
            )}
          </div>
        )}
      </Sheet>
    </>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { SortableList } from '../components/Sortable'
import { PageHeader, ProductImage, Sheet, SwipeRow } from '../components/ui'
import { addMonths, daysBetween, monthOf, paoExpiry, prettyDate, ymd } from '../lib/date'
import { go } from '../lib/route'
import { applySubOrder, productCompare } from '../lib/order'
import { loadMonth, setLog, setSettings, useStore } from '../lib/store'
import { CATEGORY_ICON, RATING_LABEL, SLOT_LABEL, STATUS_LABEL, categoryRank, type DayLog, type Product, type Slot } from '../lib/types'

const WEEK = ['日', '一', '二', '三', '四', '五', '六']
const MAX_THUMBS = 4
const CAT_KEY = 'bl:calendar-cat'

function idsOf(day: DayLog | undefined): string[] {
  if (!day) return []
  return Array.from(new Set([...(day.AM ?? []), ...(day.PM ?? [])]))
}

export default function CalendarPage() {
  const s = useStore()
  const today = ymd()
  const [month, setMonth] = useState(monthOf(today))
  const [selected, setSelected] = useState<string | null>(null)
  const [swiped, setSwiped] = useState<string | null>(null) // 左滑打開的那一列（slot:id）
  const [cat, setCat] = useState(() => sessionStorage.getItem(CAT_KEY) ?? '')
  const [filter, setFilter] = useState('')
  const [peek, setPeek] = useState<Product | null>(null)
  const [sorting, setSorting] = useState(false)
  const cmp = useMemo(() => productCompare(s.settings), [s.settings])

  useEffect(() => {
    void loadMonth(month)
  }, [month])

  const byId = useMemo(() => new Map(s.products.map((p) => [p.id, p])), [s.products])
  const log = s.logs[month] ?? {}

  // 某天用過的產品，依類別順序排列；有選類別時只留該類別
  const productsOn = (date: string): string[] =>
    idsOf(log[date])
      .filter((id) => !cat || byId.get(id)?.category === cat)
      .sort((a, b) => categoryRank(byId.get(a)?.category ?? '') - categoryRank(byId.get(b)?.category ?? ''))

  const cells = useMemo(() => {
    const [y, m] = month.split('-').map(Number)
    const first = new Date(y, m - 1, 1).getDay()
    const days = new Date(y, m, 0).getDate()
    const out: (string | null)[] = Array(first).fill(null)
    for (let d = 1; d <= days; d++) out.push(`${month}-${String(d).padStart(2, '0')}`)
    while (out.length % 7) out.push(null)
    return out
  }, [month])

  // 類別選項：產品庫裡有的類別
  const categories = useMemo(
    () => Array.from(new Set(s.products.map((p) => p.category))).sort((a, b) => categoryRank(a) - categoryRank(b)),
    [s.products],
  )

  // 產品篩選選單：只列目前類別的產品，使用中的排前面
  const options = useMemo(
    () =>
      s.products
        .filter((p) => !cat || p.category === cat)
        .sort((a, b) => {
          const rank = (p: Product) => (p.status === 'in_use' ? 0 : p.status === 'stock' ? 1 : 2)
          return rank(a) - rank(b) || a.name.localeCompare(b.name, 'zh-Hant')
        }),
    [s.products, cat],
  )

  const pickCat = (c: string) => {
    setCat(c)
    setFilter('')
    sessionStorage.setItem(CAT_KEY, c)
  }

  const filterCount = filter ? Object.values(log).filter((d) => idsOf(d).includes(filter)).length : 0
  const catDays = cat ? Object.keys(log).filter((d) => productsOn(d).length > 0).length : 0
  const [y, m] = month.split('-').map(Number)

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

        {/* 類別篩選：選了類別，每天只顯示該類別用的產品 */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {['', ...categories].map((c) => (
            <button
              key={c || 'all'}
              onClick={() => pickCat(c)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition ${
                cat === c
                  ? 'bg-rose-ink text-white'
                  : 'bg-white text-stone-600 ring-1 ring-stone-200 dark:bg-white/5 dark:text-stone-300 dark:ring-white/10'
              }`}
            >
              {c ? `${CATEGORY_ICON[c] ?? '📦'} ${c}` : '全部'}
            </button>
          ))}
        </div>

        <select className="field py-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">{cat ? `所有${cat}` : '全部產品'}</option>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {[p.brand, p.name].filter(Boolean).join(' ')}
            </option>
          ))}
        </select>
        {(filter || cat) && (
          <p className="text-center text-sm text-stone-500">
            本月{filter ? '用了' : `有用${cat}`} <b className="text-rose-ink dark:text-rose-300">{filter ? filterCount : catDays}</b> 天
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
              const ids = productsOn(date)
              const hit = filter ? ids.includes(filter) : false
              const dim = filter && !hit
              return (
                <button
                  key={date}
                  onClick={() => setSelected(date)}
                  className={`relative flex aspect-[3/4] flex-col rounded-lg p-0.5 text-left transition ${
                    hit ? 'bg-rose-ink/15 ring-2 ring-rose-ink dark:ring-rose-300' : 'bg-stone-50 dark:bg-white/5'
                  } ${dim ? 'opacity-40' : ''} ${date === today ? 'outline outline-2 outline-stone-400' : ''}`}
                >
                  <span className={`px-0.5 text-[11px] font-semibold ${date > today ? 'text-stone-300 dark:text-stone-600' : ''}`}>
                    {Number(date.slice(8))}
                  </span>
                  {cat ? (
                    // 單一類別：通常一天一樣，放大顯示；同類別用了兩樣就左右各半
                    ids.length > 0 && (
                      <div className="relative mt-auto">
                        {ids.length >= 2 && !(filter && hit) ? (
                          <div className="grid aspect-square w-full grid-cols-2 gap-px overflow-hidden rounded-md">
                            {ids.slice(0, 2).map((id) => (
                              <ProductImage key={id} product={byId.get(id)} className="h-full w-full" />
                            ))}
                          </div>
                        ) : (
                          <ProductImage
                            product={byId.get(filter && hit ? filter : ids[0])}
                            className="aspect-square w-full rounded-md"
                          />
                        )}
                        {ids.length > 2 && (
                          <span className="absolute -right-0.5 -top-1 rounded-full bg-stone-700 px-1 text-[9px] font-bold text-white">
                            +{ids.length - 2}
                          </span>
                        )}
                      </div>
                    )
                  ) : (
                    <Thumbs ids={filter ? (hit ? [filter] : []) : ids} byId={byId} />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <Sheet open={!!selected} onClose={() => (setSelected(null), setSwiped(null), setSorting(false))} title={selected ? prettyDate(selected) : ''}>
        {selected && (
          <div className="space-y-4">
            {((log[selected]?.AM?.length ?? 0) + (log[selected]?.PM?.length ?? 0) > 0) && (
              <div className="-mt-2 flex items-start justify-between gap-3">
                <p className="text-xs text-stone-400">
                  {sorting ? '按住右邊的 ≡ 上下拖曳，今日打卡的順序也會一起改' : '點產品看詳細資料，往左滑可以從這一天的紀錄移除'}
                </p>
                <button
                  className={`shrink-0 text-xs font-semibold ${sorting ? 'text-rose-ink dark:text-rose-300' : 'text-stone-400'}`}
                  onClick={() => (setSorting(!sorting), setSwiped(null))}
                >
                  {sorting ? '完成' : '↕ 排序'}
                </button>
              </div>
            )}
            {(['AM', 'PM'] as Slot[]).map((slot) => {
              const ids = [...(log[selected]?.[slot] ?? [])].sort((a, b) => {
                const pa = byId.get(a)
                const pb = byId.get(b)
                return pa && pb ? cmp(pa, pb) : pa ? -1 : pb ? 1 : 0
              })
              return (
                <section key={slot}>
                  <h3 className="mb-2 text-sm font-semibold text-stone-500">
                    {slot === 'AM' ? '☀︎' : '☾'} {SLOT_LABEL[slot]}（{ids.length}）
                  </h3>
                  {ids.length === 0 ? (
                    <p className="text-sm text-stone-400">沒有記錄</p>
                  ) : sorting ? (
                    <SortableList
                      items={ids}
                      keyOf={(id) => id}
                      gap={8}
                      onReorder={(next) => {
                        const known = next.filter((id) => byId.has(id))
                        setSettings({ ...s.settings, product_order: applySubOrder(s.products, s.settings, known) })
                      }}
                      render={(id, handle, dragging) => {
                        const p = byId.get(id)
                        return (
                          <div className={`flex items-center gap-3 rounded-xl py-1 pl-1 ${dragging ? 'bg-white shadow-md dark:bg-[#2a2230]' : ''}`}>
                            <ProductImage product={p} className="h-11 w-11 shrink-0 rounded-lg" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs text-stone-400">{p?.brand}</div>
                              <div className="truncate text-sm font-medium">{p?.name ?? '（已刪除的產品）'}</div>
                            </div>
                            {p ? handle : <span className="w-10" />}
                          </div>
                        )
                      }}
                    />
                  ) : (
                    <ul className="space-y-2">
                      {ids.map((id) => {
                        const p = byId.get(id)
                        const on = !cat || p?.category === cat
                        return (
                          <li key={id}>
                            <SwipeRow
                              open={swiped === `${slot}:${id}`}
                              onOpenChange={(o) => setSwiped(o ? `${slot}:${id}` : null)}
                              onDelete={() => {
                                setLog(selected, slot, (log[selected]?.[slot] ?? []).filter((x) => x !== id))
                                setSwiped(null)
                              }}
                              onTap={p ? () => setPeek(p) : undefined}
                            >
                            <div className={`flex items-center gap-3 py-1 pr-1 ${on ? '' : 'opacity-40'}`}>
                            <ProductImage product={p} className="h-11 w-11 shrink-0 rounded-lg" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs text-stone-400">{p?.brand}</div>
                              <div className="truncate text-sm font-medium">{p?.name ?? '（已刪除的產品）'}</div>
                            </div>
                            {p && (
                              <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-500 dark:bg-white/10 dark:text-stone-300">
                                {p.category}
                              </span>
                            )}
                            </div>
                            </SwipeRow>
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
      <Sheet open={!!peek} onClose={() => setPeek(null)}>
        {peek && <ProductPeek product={byId.get(peek.id) ?? peek} log={log} />}
      </Sheet>
    </>
  )
}

/** 月曆點產品跳出的簡要資訊 */
function ProductPeek({ product: p, log }: { product: Product; log: Record<string, DayLog> }) {
  const today = ymd()
  const end = p.finished_at ?? today
  const openedDays = p.opened_at ? daysBetween(p.opened_at, end) + 1 : null
  const expiry = p.opened_at && p.pao_months ? paoExpiry(p.opened_at, p.pao_months) : null
  const paoLeft = expiry && p.status !== 'finished' ? daysBetween(today, expiry) : null
  const monthUses = Object.values(log).reduce((n, d) => n + (d.AM?.includes(p.id) ? 1 : 0) + (d.PM?.includes(p.id) ? 1 : 0), 0)
  const latest = [...(p.reviews ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))[0]
  const rows: [string, string | null][] = [
    ['類別', `${CATEGORY_ICON[p.category] ?? ''} ${p.category}`],
    ['狀態', STATUS_LABEL[p.status]],
    ['開封日', p.opened_at ? `${p.opened_at}（第 ${openedDays} 天）` : null],
    ['開封期限', paoLeft === null ? (expiry ? `到 ${expiry}` : null) : paoLeft < 0 ? `已過期 ${-paoLeft} 天` : `還剩 ${paoLeft} 天（${expiry}）`],
    ['這個月', monthUses ? `用了 ${monthUses} 次` : null],
    ['容量', p.size || null],
    ['價格', p.price != null ? `$${p.price}` : null],
    ['評價', p.rating ? RATING_LABEL[p.rating] : null],
  ]
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <ProductImage product={p} className="h-24 w-24 shrink-0 rounded-2xl" />
        <div className="min-w-0">
          <div className="text-sm text-stone-400">{p.brand}</div>
          <div className="font-bold leading-snug">{p.name}</div>
          {p.reaction && <div className="mt-1 text-xs text-red-500">⚠️ 用了不舒服</div>}
        </div>
      </div>
      <dl className="divide-y divide-stone-100 text-sm dark:divide-white/10">
        {rows
          .filter((r): r is [string, string] => !!r[1])
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2">
              <dt className="shrink-0 text-stone-400">{k}</dt>
              <dd className={`text-right ${k === '開封期限' && paoLeft !== null && paoLeft < 30 ? 'text-red-500' : ''}`}>{v}</dd>
            </div>
          ))}
      </dl>
      {latest && (
        <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-white/5">
          <div className="mb-1 text-xs text-stone-400">最新心得・{latest.date}</div>
          <p className="line-clamp-4 whitespace-pre-wrap break-words">{latest.text}</p>
        </div>
      )}
      <button className="btn btn-soft w-full py-3" onClick={() => go(`/products/${p.id}`)}>
        查看完整資料
      </button>
    </div>
  )
}

/** 全部類別時：2×2 縮圖，超過 4 個顯示 3 張 + 「+N」 */
function Thumbs({ ids, byId }: { ids: string[]; byId: Map<string, Product> }) {
  if (!ids.length) return null
  const shown = ids.length > MAX_THUMBS ? ids.slice(0, MAX_THUMBS - 1) : ids
  const more = ids.length - shown.length
  return (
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
  )
}

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { SortableList } from '../components/Sortable'
import { Empty, PageHeader, ProductImage, Sheet } from '../components/ui'
import { addDays, defaultSlot, monthOf, prettyDate, ymd } from '../lib/date'
import { go, useRoute } from '../lib/route'
import { loadMonth, setLog, setRoutine, setSettings, useStore } from '../lib/store'
import { CATEGORY_ICON, SLOT_LABEL, categoryRank, type Product, type Routine, type Slot } from '../lib/types'

// 輪流用、支數多的類別預設收合，只顯示已勾選的；收合狀態記在這台裝置
const COLLAPSE_KEY = 'bl:today-collapsed'
const DEFAULT_COLLAPSED = ['唇彩', '腮紅']
function loadCollapsed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? 'null')
    if (Array.isArray(v)) return v
  } catch {
    /* ignore */
  }
  return DEFAULT_COLLAPSED
}

export default function TodayPage() {
  const s = useStore()
  const route = useRoute()
  const today = ymd()
  const date = route.query.get('date') || today
  const [slot, setSlot] = useState<Slot>(() => (route.query.get('slot') as Slot) || defaultSlot())
  const [toast, setToast] = useState('')
  const [collapsed, setCollapsed] = useState<string[]>(loadCollapsed)
  const saveCollapsed = (next: string[]) => {
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next))
    } catch {
      /* 存不了就只在這次有效 */
    }
  }
  const setCollapse = (c: string, on: boolean) =>
    saveCollapsed(on ? [...new Set([...collapsed, c])] : collapsed.filter((x) => x !== c))

  useEffect(() => {
    void loadMonth(monthOf(date))
  }, [date])

  const month = monthOf(date)
  const checked = s.logs[month]?.[date]?.[slot] ?? []
  const routines = s.routines.filter((r) => r.slot === slot)
  const [sheet, setSheet] = useState<null | 'apply' | 'save'>(null)
  const [newName, setNewName] = useState('')

  // 顯示使用中的產品；過去日期如果有記錄到已經不是使用中的產品，也一起列出
  const items = useMemo(() => {
    const inUse = s.products.filter((p) => p.status === 'in_use')
    const extra = checked
      .map((id) => s.products.find((p) => p.id === id))
      .filter((p): p is Product => !!p && p.status !== 'in_use')
    // 依類別的使用順序排列（洗面乳 → 精華 → 乳霜 → 防曬 → 妝前…）
    return [...inUse, ...extra].sort((a, b) => categoryRank(a.category) - categoryRank(b.category))
  }, [s.products, checked])

  // 依類別分組：類別、產品都照自己拖曳排好的順序；沒排過的照預設（類別使用順序、品牌品名）
  const catOrder = s.settings.category_order ?? []
  const prodOrder = s.settings.product_order ?? []
  const groups = useMemo(() => {
    const rankOf = (list: string[], x: string) => {
      const i = list.indexOf(x)
      return i < 0 ? Infinity : i
    }
    const catCmp = (a: string, b: string) =>
      rankOf(catOrder, a) - rankOf(catOrder, b) || categoryRank(a) - categoryRank(b) || a.localeCompare(b, 'zh-Hant')
    const map = new Map<string, Product[]>()
    for (const p of items) map.set(p.category, [...(map.get(p.category) ?? []), p])
    return [...map.entries()]
      .sort(([a], [b]) => catCmp(a, b))
      .map(([c, list]) => {
        const sorted = [...list].sort((a, b) => {
          const d = rankOf(prodOrder, a.id) - rankOf(prodOrder, b.id)
          return Number.isNaN(d) || d === 0 ? `${a.brand}${a.name}`.localeCompare(`${b.brand}${b.name}`, 'zh-Hant') : d
        })
        return [c, sorted] as [string, Product[]]
      })
  }, [items, catOrder, prodOrder])

  const [sorting, setSorting] = useState(false)
  const [sortCats, setSortCats] = useState(true)
  // 把目前畫面上的完整順序存起來（之後新加的產品會排在類別最後）
  const saveOrder = (cats: string[], byCat: Map<string, Product[]>) => {
    const keepCats = catOrder.filter((c) => !cats.includes(c))
    const ids = cats.flatMap((c) => (byCat.get(c) ?? []).map((p) => p.id))
    const keepIds = prodOrder.filter((id) => !ids.includes(id))
    setSettings({ ...s.settings, category_order: [...cats, ...keepCats], product_order: [...ids, ...keepIds] })
  }
  const groupMap = () => new Map(groups.map(([c, l]) => [c, l]))

  const allCollapsed = groups.length > 0 && groups.every(([c]) => collapsed.includes(c))

  const setDate = (d: string) => go(d === today ? `/today?slot=${slot}` : `/today?date=${d}&slot=${slot}`)

  const toggle = (id: string) => {
    const next = checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id]
    setLog(date, slot, next)
  }

  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 1800)
  }

  const applyRoutine = (routine: Routine) => {
    const valid = routine.product_ids.filter((id) => s.products.some((p) => p.id === id))
    const next = Array.from(new Set([...checked, ...valid]))
    setLog(date, slot, next)
    setSheet(null)
    flash(`已套用${routine.name}`)
  }

  // 存成流程：覆蓋既有的，或取名存成新的一組
  const saveRoutine = (r: Routine) => {
    setRoutine({ ...r, product_ids: checked })
    setSheet(null)
    setNewName('')
    flash(`已把目前勾選存成「${r.name}」`)
  }
  const applicable = routines.filter((r) => r.product_ids.length > 0)

  const isToday = date === today

  return (
    <>
      <PageHeader title={isToday ? '今日打卡' : '補登打卡'} />
      <div className="space-y-4 px-4">
        <div className="card flex items-center justify-between px-2 py-2">
          <button className="btn btn-ghost px-3" onClick={() => setDate(addDays(date, -1))} aria-label="前一天">
            ‹
          </button>
          <label className="relative flex flex-col items-center">
            <span className="text-base font-semibold">{prettyDate(date)}</span>
            <span className="text-xs text-stone-400">{isToday ? '今天' : '點這裡選日期'}</span>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="absolute inset-0 opacity-0"
            />
          </label>
          <button
            className="btn btn-ghost px-3"
            onClick={() => setDate(addDays(date, 1))}
            disabled={isToday}
            aria-label="後一天"
          >
            ›
          </button>
        </div>

        <div className="seg">
          {(['AM', 'PM'] as Slot[]).map((k) => (
            <button key={k} aria-pressed={slot === k} onClick={() => setSlot(k)}>
              {k === 'AM' ? '☀︎ ' : '☾ '}
              {SLOT_LABEL[k]}
              {(s.logs[month]?.[date]?.[k]?.length ?? 0) > 0 && (
                <span className="ml-1 text-xs text-rose-ink dark:text-rose-300">{s.logs[month]?.[date]?.[k]?.length}</span>
              )}
            </button>
          ))}
        </div>

        {items.length === 0 ? (
          <Empty>
            還沒有「使用中」的產品。
            <br />
            <button className="btn btn-soft mt-4" onClick={() => go('/products/new')}>
              ＋ 新增第一個產品
            </button>
          </Empty>
        ) : (
          <>
            {/* 類別快速跳轉；已勾選的類別打勾 */}
            <div style={{ top: 'calc(3.5rem + env(safe-area-inset-top))' }} className="sticky z-10 -mx-4 flex gap-2 overflow-x-auto bg-[#fdf8f9]/95 px-4 py-2 backdrop-blur [scrollbar-width:none] dark:bg-[#17121a]/95">
              {groups.map(([c, list]) => {
                const done = list.some((p) => checked.includes(p.id))
                return (
                  <button
                    key={c}
                    onClick={() => {
                      if (collapsed.includes(c)) setCollapse(c, false)
                      setTimeout(() => document.getElementById(`cat-${c}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
                    }}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                      done
                        ? 'bg-rose-ink text-white'
                        : 'bg-white text-stone-600 ring-1 ring-stone-200 dark:bg-white/5 dark:text-stone-300 dark:ring-white/10'
                    }`}
                  >
                    {done ? '✓ ' : `${CATEGORY_ICON[c] ?? '📦'} `}
                    {c}
                  </button>
                )
              })}
            </div>
            {groups.length > 0 && (
              <div className="flex items-center justify-between">
                <button className="text-xs text-stone-400" onClick={() => setSorting(true)}>
                  ↕ 調整順序
                </button>
                {groups.length > 1 && <button
                  className="text-xs text-stone-400"
                  onClick={() => {
                    const names = groups.map(([c]) => c)
                    saveCollapsed(
                      allCollapsed ? collapsed.filter((c) => !names.includes(c)) : [...new Set([...collapsed, ...names])],
                    )
                  }}
                >
                  {allCollapsed ? '全部展開 ▾' : '全部收合 ▴'}
                </button>}
              </div>
            )}
            {groups.map(([c, list]) => {
              const picked = list.filter((p) => checked.includes(p.id))
              const isCollapsed = collapsed.includes(c)
              const shown = isCollapsed ? picked : list
              return (
              <section key={c} id={`cat-${c}`} className="scroll-mt-28 space-y-2">
                <button
                  type="button"
                  onClick={() => setCollapse(c, !isCollapsed)}
                  className="flex w-full items-center gap-1.5 text-left text-sm font-bold text-stone-500 dark:text-stone-400"
                >
                  <span>{CATEGORY_ICON[c] ?? '📦'}</span>
                  {c}
                  {picked.length > 0 && (
                    <span className="min-w-0 truncate text-xs font-normal text-rose-ink dark:text-rose-300">
                      ✓ {picked.map((p) => p.brand).join('、')}
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-xs font-normal text-stone-400">
                    {isCollapsed ? `展開 ${list.length} 個 ▾` : '收合 ▴'}
                  </span>
                </button>
                {shown.length > 0 && (
                <div className="grid grid-cols-3 gap-3">
                  {shown.map((p) => {
                    const on = checked.includes(p.id)
                    return (
                      <button
                        key={p.id}
                        onClick={() => toggle(p.id)}
                        className={`card relative flex flex-col justify-start overflow-hidden text-left transition active:scale-[0.97] ${
                          on ? 'ring-2 ring-rose-ink dark:ring-rose-300' : ''
                        }`}
                        aria-pressed={on}
                      >
                        <ProductImage product={p} className={`aspect-square w-full ${on ? '' : 'opacity-60 grayscale-[30%]'}`} />
                        {on && (
                          <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-rose-ink text-sm font-bold text-white shadow">
                            ✓
                          </span>
                        )}
                        <div className="px-2 py-1.5">
                          <div className="truncate text-[11px] text-stone-400">{p.brand || p.category}</div>
                          <div className="line-clamp-2 text-xs font-medium leading-snug">{p.name}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
                )}
              </section>
              )
            })}
          </>
        )}
      </div>

      {/* 主要按鈕放在拇指好按的下方 */}
      {items.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20">
          <div className="mx-auto flex max-w-md gap-2 px-4">
            <button
              className="btn btn-primary min-w-0 flex-1 truncate py-3"
              onClick={() => (applicable.length === 1 ? applyRoutine(applicable[0]) : applicable.length ? setSheet('apply') : go('/routines'))}
            >
              {applicable.length === 1 ? `套用「${applicable[0].name}」` : applicable.length ? '套用流程 ▾' : '設定流程'}
            </button>
            <button className="btn btn-ghost py-3 shadow-sm" onClick={() => setSheet('save')} disabled={!checked.length}>
              存成流程
            </button>
          </div>
        </div>
      )}
      {items.length > 0 && <div className="h-16" />}

      <Sheet open={sheet === 'apply'} onClose={() => setSheet(null)} title={`套用${SLOT_LABEL[slot]}流程`}>
        <div className="space-y-2">
          {applicable.map((r) => (
            <button key={r.id} onClick={() => applyRoutine(r)} className="card flex w-full items-center justify-between p-3 text-left">
              <span className="font-semibold">{r.name}</span>
              <span className="text-xs text-stone-400">{r.product_ids.length} 樣</span>
            </button>
          ))}
          <button className="w-full py-2 text-sm text-stone-400" onClick={() => go('/routines')}>
            管理流程 ›
          </button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'save'} onClose={() => setSheet(null)} title={`把目前勾選的 ${checked.length} 樣存成流程`}>
        <div className="space-y-3">
          {routines.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-stone-400">覆蓋現有的流程</p>
              {routines.map((r) => (
                <button key={r.id} onClick={() => saveRoutine(r)} className="card flex w-full items-center justify-between p-3 text-left">
                  <span className="font-semibold">{r.name}</span>
                  <span className="text-xs text-stone-400">目前 {r.product_ids.length} 樣 → {checked.length} 樣</span>
                </button>
              ))}
            </div>
          )}
          <div className="space-y-2">
            <p className="text-xs text-stone-400">或存成新的一組</p>
            <div className="flex gap-2">
              <input
                className="field flex-1"
                value={newName}
                placeholder={slot === 'AM' ? '例如：上班妝' : '例如：敷面膜日'}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button
                className="btn btn-primary"
                disabled={!newName.trim()}
                onClick={() => saveRoutine({ id: `r_${Date.now().toString(36)}`, name: newName.trim(), slot, product_ids: [] })}
              >
                新增
              </button>
            </div>
          </div>
          <button className="w-full py-2 text-sm text-stone-400" onClick={() => go('/routines')}>
            管理流程 ›
          </button>
        </div>
      </Sheet>

      {sorting && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[#fdf8f9] dark:bg-[#17121a]">
          <div
            style={{ paddingTop: 'env(safe-area-inset-top)' }}
            className="sticky top-0 z-20 flex items-center justify-between bg-[#fdf8f9]/95 px-4 py-3 backdrop-blur dark:bg-[#17121a]/95"
          >
            <button
              className="text-sm text-stone-500"
              onClick={() => setSettings({ ...s.settings, category_order: undefined, product_order: undefined })}
            >
              恢復預設
            </button>
            <h2 className="font-bold">調整順序</h2>
            <button className="text-sm font-bold text-rose-ink dark:text-rose-300" onClick={() => setSorting(false)}>
              完成
            </button>
          </div>
          <div className="space-y-2 px-4 pb-3">
            <div className="seg">
              <button aria-pressed={sortCats} onClick={() => setSortCats(true)}>
                排類別
              </button>
              <button aria-pressed={!sortCats} onClick={() => setSortCats(false)}>
                排產品
              </button>
            </div>
            <p className="text-xs text-stone-400">
              {sortCats ? '按住右邊的 ≡ 上下拖曳，調整類別的先後。' : '按住產品右邊的 ≡ 上下拖曳，在同一類別裡調整先後。'}
            </p>
          </div>
          <div className="px-4 pb-10">
            <SortableList
              items={groups}
              keyOf={([c]) => c}
              gap={12}
              onReorder={(next) => saveOrder(next.map(([c]) => c), groupMap())}
              render={([c, list], handle, dragging) => (
                <section className={`card p-2 ${dragging ? 'shadow-lg ring-2 ring-rose-ink/40' : ''}`}>
                  <div className={`flex items-center gap-2 pl-2 text-sm font-bold text-stone-600 dark:text-stone-300 ${sortCats ? '' : 'py-2'}`}>
                    <span>{CATEGORY_ICON[c] ?? '📦'}</span>
                    <span className="flex-1">{c}</span>
                    {sortCats ? handle : <span className="text-xs font-normal text-stone-400">{list.length} 個</span>}
                  </div>
                  {sortCats ? null : list.length > 1 ? (
                    <SortableList
                      items={list}
                      keyOf={(p) => p.id}
                      gap={4}
                      onReorder={(nextList) => {
                        const m = groupMap()
                        m.set(c, nextList)
                        saveOrder(groups.map(([x]) => x), m)
                      }}
                      render={(p, h, d) => <SortRow product={p} handle={h} dragging={d} />}
                    />
                  ) : (
                    list.map((p) => <SortRow key={p.id} product={p} />)
                  )}
                </section>
              )}
            />
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed inset-x-0 top-20 z-50 flex justify-center">
          <div className="rounded-full bg-stone-900/85 px-4 py-2 text-sm text-white">{toast}</div>
        </div>
      )}
    </>
  )
}

function SortRow({ product: p, handle, dragging }: { product: Product; handle?: ReactNode; dragging?: boolean }) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl py-1 pl-2 ${dragging ? 'bg-white shadow-md dark:bg-[#2a2230]' : ''}`}
    >
      <ProductImage product={p} className="h-10 w-10 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11px] text-stone-400">{p.brand}</div>
        <div className="truncate text-sm">{p.name}</div>
      </div>
      {handle ?? <span className="w-10" />}
    </div>
  )
}

// 流程管理：#/routines 列表、#/routines/<id> 編輯、#/routines/new?slot=AM 新增
import { useEffect, useMemo, useState } from 'react'
import { Empty, PageHeader, ProductImage, Sheet } from '../components/ui'
import { go, useRoute } from '../lib/route'
import { deleteRoutine, setRoutine, useStore } from '../lib/store'
import { CATEGORY_ICON, SLOT_LABEL, categoryRank, type Product, type Routine, type Slot } from '../lib/types'

export function RoutinesPage() {
  const s = useStore()
  const byId = useMemo(() => new Map(s.products.map((p) => [p.id, p])), [s.products])

  return (
    <>
      <PageHeader title="流程管理" left={<button onClick={() => go('/today')}>‹</button>} />
      <div className="space-y-5 px-4 pb-6">
        <p className="text-xs leading-relaxed text-stone-400">
          流程是一組常一起用的產品。在今日打卡按「套用」，就會一次勾好整組；早上和晚上都可以存好幾組，例如「上班妝」「假日淡妝」。
        </p>
        {(['AM', 'PM'] as Slot[]).map((slot) => {
          const list = s.routines.filter((r) => r.slot === slot)
          return (
            <section key={slot} className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-stone-500 dark:text-stone-400">
                  {slot === 'AM' ? '☀︎' : '☾'} {SLOT_LABEL[slot]}
                </h2>
                <button className="text-sm font-semibold text-rose-ink dark:text-rose-300" onClick={() => go(`/routines/new?slot=${slot}`)}>
                  ＋ 新增
                </button>
              </div>
              {list.length === 0 ? (
                <p className="card px-4 py-3 text-sm text-stone-400">還沒有{SLOT_LABEL[slot]}的流程。</p>
              ) : (
                list.map((r) => {
                  const ps = r.product_ids.map((id) => byId.get(id)).filter((p): p is Product => !!p)
                  return (
                    <button key={r.id} onClick={() => go(`/routines/${r.id}`)} className="card block w-full space-y-2 p-3 text-left">
                      <div className="flex items-baseline justify-between">
                        <span className="font-semibold">{r.name}</span>
                        <span className="text-xs text-stone-400">{ps.length} 樣 ›</span>
                      </div>
                      {ps.length > 0 ? (
                        <div className="flex gap-1.5 overflow-hidden">
                          {ps.slice(0, 8).map((p) => (
                            <ProductImage key={p.id} product={p} className="h-10 w-10 shrink-0 rounded-lg" />
                          ))}
                          {ps.length > 8 && <span className="self-center text-xs text-stone-400">+{ps.length - 8}</span>}
                        </div>
                      ) : (
                        <p className="text-xs text-stone-400">還沒有產品，點進去加入</p>
                      )}
                    </button>
                  )
                })
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}

export function RoutineEditor({ routineId }: { routineId: string }) {
  const s = useStore()
  const route = useRoute()
  const isNew = routineId === 'new'
  const existing = s.routines.find((r) => r.id === routineId)
  const [r, setR] = useState<Routine>(
    () =>
      existing ?? {
        id: `r_${Date.now().toString(36)}`,
        name: '',
        slot: (route.query.get('slot') as Slot) || 'AM',
        product_ids: [],
      },
  )
  // 直接開這頁時流程可能還沒載入：載入後再換成這個流程
  useEffect(() => {
    if (existing && r.id !== existing.id) setR(existing)
  }, [existing, r.id])
  const [picking, setPicking] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const byId = useMemo(() => new Map(s.products.map((p) => [p.id, p])), [s.products])

  if (!isNew && !existing)
    return (
      <>
        <PageHeader title="流程" left={<button onClick={() => go('/routines')}>‹</button>} />
        <Empty>{s.loaded ? '找不到這個流程' : '載入中…'}</Empty>
      </>
    )

  const ids = r.product_ids.filter((id) => byId.has(id))
  const move = (i: number, d: number) => {
    const next = [...ids]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x)
    setR({ ...r, product_ids: next })
  }
  const remove = (id: string) => setR({ ...r, product_ids: ids.filter((x) => x !== id) })
  const sortByCategory = () =>
    setR({ ...r, product_ids: [...ids].sort((a, b) => categoryRank(byId.get(a)!.category) - categoryRank(byId.get(b)!.category)) })

  const save = () => {
    setRoutine({ ...r, name: r.name.trim() || (r.slot === 'AM' ? '早晨流程' : '晚間流程'), product_ids: ids })
    go('/routines')
  }

  // 加入產品：使用中的，依類別分組
  const groups = (() => {
    const out: [string, Product[]][] = []
    for (const p of s.products
      .filter((p) => p.status === 'in_use')
      .sort((a, b) => categoryRank(a.category) - categoryRank(b.category) || `${a.brand}${a.name}`.localeCompare(`${b.brand}${b.name}`, 'zh-Hant'))) {
      const last = out[out.length - 1]
      if (last && last[0] === p.category) last[1].push(p)
      else out.push([p.category, [p]])
    }
    return out
  })()
  const togglePick = (id: string) =>
    setR({ ...r, product_ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] })

  return (
    <>
      <PageHeader
        title={isNew ? '新增流程' : '編輯流程'}
        left={<button onClick={() => go('/routines')}>‹</button>}
        right={
          <button className="text-sm font-bold text-rose-ink dark:text-rose-300" onClick={save}>
            儲存
          </button>
        }
      />
      <div className="space-y-4 px-4 pb-8">
        <label className="block">
          <span className="label">名稱</span>
          <input
            className="field"
            value={r.name}
            placeholder={r.slot === 'AM' ? '例如：上班妝、早晨保養' : '例如：晚間保養、敷面膜日'}
            onChange={(e) => setR({ ...r, name: e.target.value })}
          />
        </label>
        <div className="seg">
          {(['AM', 'PM'] as Slot[]).map((k) => (
            <button key={k} aria-pressed={r.slot === k} onClick={() => setR({ ...r, slot: k })}>
              {k === 'AM' ? '☀︎ ' : '☾ '}
              {SLOT_LABEL[k]}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-stone-500 dark:text-stone-400">產品（{ids.length}）</span>
          {ids.length > 1 && (
            <button className="text-xs text-stone-400" onClick={sortByCategory}>
              依保養順序排列
            </button>
          )}
        </div>
        {ids.length === 0 ? (
          <p className="card px-4 py-3 text-sm text-stone-400">還沒有產品。</p>
        ) : (
          <ul className="card divide-y divide-stone-100 dark:divide-white/10">
            {ids.map((id, i) => {
              const p = byId.get(id)!
              return (
                <li key={id} className="flex items-center gap-2 px-2 py-1.5">
                  <ProductImage product={p} className="h-10 w-10 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs text-stone-400">
                      {CATEGORY_ICON[p.category] ?? '📦'} {p.brand}
                    </div>
                    <div className="truncate text-sm">{p.name}</div>
                    {p.status !== 'in_use' && <div className="text-[11px] text-amber-600">目前不是使用中</div>}
                  </div>
                  <button className="px-1.5 text-stone-400 disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)} aria-label="上移">
                    ↑
                  </button>
                  <button className="px-1.5 text-stone-400 disabled:opacity-20" disabled={i === ids.length - 1} onClick={() => move(i, 1)} aria-label="下移">
                    ↓
                  </button>
                  <button className="px-1.5 text-stone-400" onClick={() => remove(id)} aria-label="移除">
                    ✕
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <button className="btn btn-soft w-full" onClick={() => setPicking(true)}>
          ＋ 加入產品
        </button>
        <button className="btn btn-primary w-full py-3" onClick={save}>
          儲存流程
        </button>
        {!isNew &&
          (confirmDelete ? (
            <div className="flex gap-2">
              <button className="btn btn-ghost flex-1" onClick={() => setConfirmDelete(false)}>
                取消
              </button>
              <button
                className="btn flex-1 bg-red-500 text-white"
                onClick={() => {
                  deleteRoutine(existing!)
                  go('/routines', true)
                }}
              >
                確定刪除
              </button>
            </div>
          ) : (
            <button className="w-full py-2 text-sm text-red-500" onClick={() => setConfirmDelete(true)}>
              刪除這個流程
            </button>
          ))}
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title="加入產品">
        <div className="space-y-3">
          {groups.map(([c, list]) => (
            <section key={c}>
              <h3 className="mb-1.5 text-xs font-bold text-stone-500">
                {CATEGORY_ICON[c] ?? '📦'} {c}
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {list.map((p) => {
                  const on = ids.includes(p.id)
                  return (
                    <button
                      key={p.id}
                      onClick={() => togglePick(p.id)}
                      className={`card relative overflow-hidden ${on ? 'ring-2 ring-rose-ink dark:ring-rose-300' : 'opacity-70'}`}
                    >
                      <ProductImage product={p} className="aspect-square w-full" />
                      <div className="truncate px-1 py-0.5 text-[10px]">{p.brand}</div>
                      {on && (
                        <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-ink text-xs font-bold text-white">
                          ✓
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
          <button className="btn btn-primary sticky bottom-0 w-full" onClick={() => setPicking(false)}>
            完成（{ids.length}）
          </button>
        </div>
      </Sheet>
    </>
  )
}

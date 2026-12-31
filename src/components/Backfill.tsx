import { useEffect, useState } from 'react'
import { addDays, addMonths, monthOf, parseYmd, ymd } from '../lib/date'
import { loadMonth, setLog, useStore } from '../lib/store'
import type { Product, Slot } from '../lib/types'

/** 補記使用日：選早上或晚上，在月曆上點哪幾天用了這個產品 */
export function BackfillCalendar({ product }: { product: Product }) {
  const s = useStore()
  const today = ymd()
  const [month, setMonth] = useState(monthOf(today))
  const [slot, setSlot] = useState<Slot>('AM')

  useEffect(() => {
    loadMonth(month)
  }, [month])

  const log = s.logs[month] ?? {}
  const first = `${month}-01`
  const lead = parseYmd(first).getDay() // 這個月 1 號是星期幾
  const daysInMonth = parseYmd(addDays(`${addMonths(month, 1)}-01`, -1)).getDate()
  const dates = Array.from({ length: daysInMonth }, (_, i) => addDays(first, i))
  const has = (d: string, sl: Slot) => !!log[d]?.[sl]?.includes(product.id)

  const toggle = (d: string) => {
    if (d > today) return
    const ids = log[d]?.[slot] ?? []
    setLog(d, slot, has(d, slot) ? ids.filter((x) => x !== product.id) : [...ids, product.id])
  }

  const used = dates.filter((d) => has(d, 'AM') || has(d, 'PM')).length
  const times = dates.reduce((n, d) => n + (has(d, 'AM') ? 1 : 0) + (has(d, 'PM') ? 1 : 0), 0)
  const loaded = s.loadedMonths.includes(month)
  const [y, m] = month.split('-').map(Number)

  return (
    <div className="space-y-3">
      <div className="seg">
        <button aria-pressed={slot === 'AM'} onClick={() => setSlot('AM')}>
          ☀︎ 早上
        </button>
        <button aria-pressed={slot === 'PM'} onClick={() => setSlot('PM')}>
          ☾ 晚上
        </button>
      </div>

      <div className="flex items-center justify-between">
        <button className="px-3 py-1 text-xl text-stone-500" onClick={() => setMonth(addMonths(month, -1))}>
          ‹
        </button>
        <div className="text-center">
          <div className="font-bold">
            {y} 年 {m} 月
          </div>
          <div className="text-xs text-stone-400">{loaded ? `用了 ${used} 天、共 ${times} 次` : '載入中…'}</div>
        </div>
        <button
          className="px-3 py-1 text-xl text-stone-500 disabled:opacity-20"
          disabled={month >= monthOf(today)}
          onClick={() => setMonth(addMonths(month, 1))}
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-stone-400">
        {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`e${i}`} />
        ))}
        {dates.map((d) => {
          const on = has(d, slot)
          const am = has(d, 'AM')
          const pm = has(d, 'PM')
          const future = d > today
          return (
            <button
              key={d}
              disabled={future || !loaded}
              onClick={() => toggle(d)}
              className={`flex aspect-square flex-col items-center justify-center rounded-xl text-sm transition ${
                on
                  ? 'bg-rose-500 font-bold text-white'
                  : 'bg-stone-100 dark:bg-white/5'
              } ${future ? 'opacity-30' : ''} ${d === today ? 'ring-2 ring-rose-300' : ''}`}
            >
              {Number(d.slice(8))}
              <span className="flex h-2 gap-0.5 text-[8px] leading-none">
                {am && <span className={on && slot === 'AM' ? 'text-white' : 'text-amber-500'}>☀︎</span>}
                {pm && <span className={on && slot === 'PM' ? 'text-white' : 'text-indigo-400'}>☾</span>}
              </span>
            </button>
          )
        })}
      </div>
      <p className="text-xs text-stone-400">
        點日期就會記上「{slot === 'AM' ? '早上' : '晚上'}」用了這個產品，再點一次取消。小圖示 ☀︎ ☾ 表示那天早上、晚上有沒有用。
      </p>
    </div>
  )
}

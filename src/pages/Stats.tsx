import { PageHeader } from '../components/ui'
import { ymd } from '../lib/date'
import { useStore } from '../lib/store'

// Phase 3 會在這裡加上空瓶統計、空瓶牆、各類別平均使用天數、PAO 過期清單。
export default function StatsPage() {
  const s = useStore()
  const thisMonth = ymd().slice(0, 7)
  const log = s.logs[thisMonth] ?? {}
  const days = Object.keys(log).length
  const year = ymd().slice(0, 4)
  const finishedThisYear = s.products.filter((p) => p.status === 'finished' && p.finished_at?.startsWith(year)).length

  const cards = [
    { label: '使用中', value: s.products.filter((p) => p.status === 'in_use').length },
    { label: '囤貨', value: s.products.filter((p) => p.status === 'stock').length },
    { label: `${year} 空瓶`, value: finishedThisYear },
    { label: '本月打卡天數', value: days },
  ]

  return (
    <>
      <PageHeader title="統計" />
      <div className="space-y-4 px-4">
        <div className="grid grid-cols-2 gap-3">
          {cards.map((c) => (
            <div key={c.label} className="card p-4">
              <div className="text-3xl font-bold">{c.value}</div>
              <div className="text-sm text-stone-400">{c.label}</div>
            </div>
          ))}
        </div>
        <p className="text-center text-sm text-stone-400">空瓶牆、平均使用天數、PAO 過期提醒會在 Phase 3 加上。</p>
      </div>
    </>
  )
}

import { useEffect } from 'react'
import { BottomNav } from './components/ui'
import { loadConfig } from './lib/config'
import { useRoute } from './lib/route'
import { refresh } from './lib/store'
import CalendarPage from './pages/Calendar'
import ProductDetail from './pages/ProductDetail'
import ProductForm from './pages/ProductForm'
import ProductsPage from './pages/Products'
import SettingsPage from './pages/Settings'
import StatsPage from './pages/Stats'
import TodayPage from './pages/Today'
import { RoutineEditor, RoutinesPage } from './pages/Routines'
import SearchPage from './pages/Search'

export default function App() {
  const route = useRoute()
  const hasToken = !!loadConfig().token

  useEffect(() => {
    void refresh()
  }, [])

  const [section, id, sub] = route.path
  let page
  if (!hasToken || section === 'settings') page = <SettingsPage firstRun={!hasToken} />
  else if (section === 'calendar') page = <CalendarPage />
  else if (section === 'products' && id === 'new') page = <ProductForm key={route.query.get('from') ?? 'new'} copyFromId={route.query.get('from') ?? undefined} />
  else if (section === 'products' && id && sub === 'edit') page = <ProductForm productId={id} />
  else if (section === 'products' && id) page = <ProductDetail productId={id} />
  else if (section === 'products') page = <ProductsPage />
  else if (section === 'stats') page = <StatsPage />
  else if (section === 'routines' && id) page = <RoutineEditor key={id} routineId={id} />
  else if (section === 'routines') page = <RoutinesPage />
  else if (section === 'search') page = <SearchPage />
  else page = <TodayPage />

  return (
    <div className="mx-auto min-h-dvh max-w-md">
      <main className="pb-nav">{page}</main>
      {hasToken && <BottomNav />}
    </div>
  )
}

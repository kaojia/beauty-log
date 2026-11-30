// 全域狀態 + 離線佇列。
//
// 流程：使用者操作 → enqueue(op) → 立刻套用到本機畫面（optimistic UI）並存進 localStorage
//      → 稍等一下合併多次點擊 → flush() 依檔案分批：讀最新檔案(sha) → 套用 op → PUT
//      → 遇到 409/422（sha 不符）就重新讀取、重新套用再送。
// 網路斷線時 op 留在 localStorage 佇列，恢復連線（online 事件或定時重試）後自動補送。
import { useSyncExternalStore } from 'react'
import { loadConfig } from './config'
import {
  GitHubError,
  NetworkError,
  getJson,
  getSha,
  isConflict,
  listDir,
  putFile,
  textToBase64,
} from './github'
import { monthOf, ymd } from './date'
import type { AppSettings, MonthLog, Product, Routine, Slot } from './types'

// ---------- Ops ----------

interface OpBase {
  id: string
  ts: number
  msg: string
}
export type Op =
  | (OpBase & { kind: 'log'; date: string; slot: Slot; ids: string[] })
  | (OpBase & { kind: 'product.upsert'; product: Product })
  | (OpBase & { kind: 'product.delete'; productId: string })
  | (OpBase & { kind: 'routine.set'; routine: Routine })
  | (OpBase & { kind: 'routine.delete'; routineId: string })
  | (OpBase & { kind: 'settings.set'; settings: AppSettings })
  | (OpBase & { kind: 'image.put'; path: string; base64: string })

export const PRODUCTS_FILE = 'data/products.json'
export const ROUTINES_FILE = 'data/routines.json'
export const SETTINGS_FILE = 'data/settings.json'
export const logFile = (month: string) => `data/logs/${month}.json`

function fileOf(op: Op): string {
  switch (op.kind) {
    case 'log':
      return logFile(monthOf(op.date))
    case 'product.upsert':
    case 'product.delete':
      return PRODUCTS_FILE
    case 'routine.set':
    case 'routine.delete':
      return ROUTINES_FILE
    case 'settings.set':
      return SETTINGS_FILE
    case 'image.put':
      return op.path
  }
}

function applyOp(data: unknown, op: Op): unknown {
  switch (op.kind) {
    case 'log': {
      const m: MonthLog = { ...(data as MonthLog) }
      const day = { ...(m[op.date] ?? {}) }
      if (op.ids.length) day[op.slot] = op.ids
      else delete day[op.slot]
      if (Object.keys(day).length) m[op.date] = day
      else delete m[op.date]
      const sorted: MonthLog = {}
      for (const k of Object.keys(m).sort()) sorted[k] = m[k]
      return sorted
    }
    case 'product.upsert': {
      const list = [...(data as Product[])]
      const i = list.findIndex((p) => p.id === op.product.id)
      if (i >= 0) list[i] = op.product
      else list.push(op.product)
      return list
    }
    case 'product.delete':
      return (data as Product[]).filter((p) => p.id !== op.productId)
    case 'routine.set': {
      const list = [...(data as Routine[])]
      const i = list.findIndex((r) => r.id === op.routine.id)
      if (i >= 0) list[i] = op.routine
      else list.push(op.routine)
      return list
    }
    case 'routine.delete':
      return (data as Routine[]).filter((r) => r.id !== op.routineId)
    case 'settings.set':
      return { ...(data as AppSettings), ...op.settings }
    case 'image.put':
      return data
  }
}

// ---------- State ----------

export interface State {
  products: Product[]
  routines: Routine[]
  settings: AppSettings
  logs: Record<string, MonthLog>
  loadedMonths: string[]
  queue: Op[]
  syncing: boolean
  loading: boolean
  loaded: boolean
  lastError: string | null
  lastSyncedAt: number | null
}

const CACHE_KEY = 'bl:cache'
const QUEUE_KEY = 'bl:queue'

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const cached = readLS<Pick<State, 'products' | 'routines' | 'logs' | 'settings'>>(CACHE_KEY, {
  products: [],
  routines: [],
  settings: {},
  logs: {},
})

let state: State = {
  products: cached.products ?? [],
  routines: cached.routines ?? [],
  settings: cached.settings ?? {},
  logs: cached.logs ?? {},
  loadedMonths: [],
  queue: readLS<Op[]>(QUEUE_KEY, []),
  syncing: false,
  loading: false,
  loaded: false,
  lastError: null,
  lastSyncedAt: null,
}

const listeners = new Set<() => void>()

function setState(patch: Partial<State>) {
  state = { ...state, ...patch }
  if ('products' in patch || 'routines' in patch || 'logs' in patch || 'settings' in patch) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ products: state.products, routines: state.routines, settings: state.settings, logs: state.logs }))
    } catch {
      /* 容量不足就算了，資料仍在 GitHub */
    }
  }
  if ('queue' in patch) {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(state.queue))
    } catch {
      state = { ...state, lastError: '手機儲存空間不足，離線佇列可能無法保存' }
    }
  }
  listeners.forEach((l) => l())
}

export function getState(): State {
  return state
}

export function useStore(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}

/** 把某個檔案的資料寫進畫面狀態 */
function setFileData(file: string, data: unknown) {
  if (file === PRODUCTS_FILE) setState({ products: data as Product[] })
  else if (file === ROUTINES_FILE) setState({ routines: data as Routine[] })
  else if (file === SETTINGS_FILE) setState({ settings: data as AppSettings })
  else if (file.startsWith('data/logs/')) {
    const month = file.slice('data/logs/'.length, -'.json'.length)
    setState({ logs: { ...state.logs, [month]: data as MonthLog } })
  }
}

function fileFallback(file: string): unknown {
  return file === PRODUCTS_FILE || file === ROUTINES_FILE ? [] : {}
}

/** 遠端資料 + 還沒送出的 op = 畫面上該顯示的資料 */
function withPending(file: string, data: unknown, exclude?: Set<string>): unknown {
  let d = data
  for (const op of state.queue) {
    if (exclude?.has(op.id)) continue
    if (fileOf(op) === file) d = applyOp(d, op)
  }
  return d
}

function currentData(file: string): unknown {
  if (file === PRODUCTS_FILE) return state.products
  if (file === ROUTINES_FILE) return state.routines
  if (file === SETTINGS_FILE) return state.settings
  const month = file.slice('data/logs/'.length, -'.json'.length)
  return state.logs[month] ?? {}
}

// ---------- 讀取 ----------

export async function refresh(): Promise<void> {
  if (!loadConfig().token) return
  setState({ loading: true })
  try {
    const months = Array.from(new Set([...state.loadedMonths, monthOf(ymd())]))
    const [p, r, st, ...ms] = await Promise.all([
      getJson<Product[]>(PRODUCTS_FILE, []),
      getJson<Routine[]>(ROUTINES_FILE, []),
      getJson<AppSettings>(SETTINGS_FILE, {}),
      ...months.map((m) => getJson<MonthLog>(logFile(m), {})),
    ])
    const logs = { ...state.logs }
    months.forEach((m, i) => (logs[m] = withPending(logFile(m), ms[i].data) as MonthLog))
    setState({
      products: withPending(PRODUCTS_FILE, p.data) as Product[],
      routines: withPending(ROUTINES_FILE, r.data) as Routine[],
      settings: withPending(SETTINGS_FILE, st.data) as AppSettings,
      logs,
      loadedMonths: months,
      loaded: true,
      loading: false,
      lastError: state.queue.length ? state.lastError : null,
    })
    lastRefresh = Date.now()
    void flush()
  } catch (e) {
    setState({ loading: false, lastError: describe(e) })
  }
}

export async function loadMonth(month: string, force = false): Promise<void> {
  if (!loadConfig().token) return
  if (!force && state.loadedMonths.includes(month)) return
  try {
    const { data } = await getJson<MonthLog>(logFile(month), {})
    setState({
      logs: { ...state.logs, [month]: withPending(logFile(month), data) as MonthLog },
      loadedMonths: Array.from(new Set([...state.loadedMonths, month])),
    })
  } catch (e) {
    setState({ lastError: describe(e) })
  }
}

/** 產品詳細頁算累計使用次數時，載入所有月份的打卡檔 */
export async function loadAllMonths(): Promise<void> {
  if (!loadConfig().token) return
  try {
    const names = await listDir('data/logs')
    const months = names.filter((n) => /^\d{4}-\d{2}\.json$/.test(n)).map((n) => n.slice(0, 7))
    await Promise.all(months.map((m) => loadMonth(m)))
  } catch (e) {
    setState({ lastError: describe(e) })
  }
}

// ---------- 寫入 ----------

let flushTimer: ReturnType<typeof setTimeout> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let flushing = false
let flushAgain = false
let lastRefresh = 0

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
type NewOp = DistributiveOmit<Op, 'id' | 'ts'>

function enqueue(input: NewOp) {
  const op = { ...input, id: uid(), ts: Date.now() } as Op
  let queue = state.queue
  // 合併同一筆資料的連續修改，避免每點一下就一個 commit
  if (op.kind === 'log') {
    queue = queue.filter((o) => !(o.kind === 'log' && o.date === op.date && o.slot === op.slot))
  } else if (op.kind === 'product.upsert') {
    const prev = queue.find((o) => o.kind === 'product.upsert' && o.product.id === op.product.id)
    if (prev && prev.msg.startsWith('product: add')) op.msg = prev.msg
    queue = queue.filter((o) => !(o.kind === 'product.upsert' && o.product.id === op.product.id))
  } else if (op.kind === 'routine.set' || op.kind === 'routine.delete') {
    const rid = op.kind === 'routine.set' ? op.routine.id : op.routineId
    queue = queue.filter(
      (o) => !((o.kind === 'routine.set' && o.routine.id === rid) || (o.kind === 'routine.delete' && o.routineId === rid)),
    )
  } else if (op.kind === 'image.put') {
    queue = queue.filter((o) => !(o.kind === 'image.put' && o.path === op.path))
  } else if (op.kind === 'settings.set') {
    // 設定是整份覆蓋，前面還沒送的併進來就好
    const prev = queue.filter((o): o is Extract<Op, { kind: 'settings.set' }> => o.kind === 'settings.set')
    if (prev.length) op.settings = Object.assign({}, ...prev.map((o) => o.settings), op.settings)
    queue = queue.filter((o) => o.kind !== 'settings.set')
  }
  const file = fileOf(op)
  setState({ queue: [...queue, op] })
  if (op.kind !== 'image.put') setFileData(file, applyOp(currentData(file), op))
  scheduleFlush()
}

function scheduleFlush(delay = 1200) {
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(() => void flush(), delay)
}

function commitMessage(batch: Op[]): string {
  const first = batch[0].msg
  return batch.length > 1 ? `${first} (+${batch.length - 1})` : first
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function pushJson(file: string, batch: Op[]) {
  const batchIds = new Set(batch.map((o) => o.id))
  for (let attempt = 0; ; attempt++) {
    const remote = await getJson<unknown>(file, fileFallback(file))
    let merged = remote.data
    for (const op of batch) merged = applyOp(merged, op)
    const changed = JSON.stringify(merged) !== JSON.stringify(remote.data)
    if (changed || !remote.sha) {
      try {
        await putFile(file, textToBase64(JSON.stringify(merged, null, 2) + '\n'), commitMessage(batch), remote.sha)
      } catch (e) {
        if (isConflict(e) && attempt < 4) {
          await sleep(400 * (attempt + 1))
          continue
        }
        throw e
      }
    }
    // 遠端可能有其他裝置的修改，用合併後的結果 + 新排進來的 op 更新畫面
    setFileData(file, withPending(file, merged, batchIds))
    return
  }
}

async function pushImage(op: Extract<Op, { kind: 'image.put' }>) {
  for (let attempt = 0; ; attempt++) {
    const sha = await getSha(op.path)
    try {
      await putFile(op.path, op.base64, op.msg, sha)
      return
    } catch (e) {
      if (isConflict(e) && attempt < 4) {
        await sleep(400 * (attempt + 1))
        continue
      }
      throw e
    }
  }
}

export async function flush(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (flushing) {
    flushAgain = true
    return
  }
  if (!loadConfig().token || !state.queue.length) return
  flushing = true
  setState({ syncing: true })
  try {
    while (state.queue.length) {
      const first = state.queue[0]
      const file = fileOf(first)
      const batch = state.queue.filter((o) => fileOf(o) === file)
      if (first.kind === 'image.put') await pushImage(first)
      else await pushJson(file, batch)
      const done = new Set((first.kind === 'image.put' ? [first] : batch).map((o) => o.id))
      setState({ queue: state.queue.filter((o) => !done.has(o.id)) })
    }
    setState({ lastError: null, lastSyncedAt: Date.now() })
  } catch (e) {
    setState({ lastError: describe(e) })
    const authProblem = e instanceof GitHubError && (e.status === 401 || e.status === 403 || e.status === 404)
    if (!authProblem) {
      if (retryTimer) clearTimeout(retryTimer)
      retryTimer = setTimeout(() => void flush(), e instanceof NetworkError ? 30_000 : 60_000)
    }
  } finally {
    flushing = false
    setState({ syncing: false })
    if (flushAgain) {
      flushAgain = false
      void flush()
    }
  }
}

function describe(e: unknown): string {
  if (e instanceof NetworkError) return '目前離線，變更已存在手機，恢復連線後會自動補送'
  if (e instanceof GitHubError) {
    if (e.status === 401) return 'Token 無效或已過期，請到設定頁重新輸入'
    if (e.status === 403) return `沒有寫入權限或達到 API 上限（${e.message}）`
    if (e.status === 404) return '找不到 repo 或 data 分支，請到設定頁檢查'
    return `GitHub 錯誤：${e.message}`
  }
  return e instanceof Error ? e.message : String(e)
}

// ---------- 對外的動作 ----------

export function setLog(date: string, slot: Slot, ids: string[]) {
  enqueue({ kind: 'log', date, slot, ids, msg: `log: ${date} ${slot}` })
}

export function upsertProduct(product: Product, isNew: boolean) {
  const label = [product.brand, product.name].filter(Boolean).join(' ')
  enqueue({ kind: 'product.upsert', product, msg: `product: ${isNew ? 'add' : 'update'} ${label}` })
}

export function deleteProduct(product: Product) {
  const label = [product.brand, product.name].filter(Boolean).join(' ')
  enqueue({ kind: 'product.delete', productId: product.id, msg: `product: delete ${label}` })
}

export function setRoutine(routine: Routine) {
  enqueue({ kind: 'routine.set', routine, msg: `routine: update ${routine.name}` })
}

export function deleteRoutine(routine: Routine) {
  enqueue({ kind: 'routine.delete', routineId: routine.id, msg: `routine: delete ${routine.name}` })
}

export function setSettings(settings: AppSettings) {
  enqueue({ kind: 'settings.set', settings, msg: 'settings: update' })
}

export function putImage(path: string, base64: string) {
  enqueue({ kind: 'image.put', path, base64, msg: `image: ${path}` })
}

export function clearLocalData() {
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem(QUEUE_KEY)
  setState({ products: [], routines: [], settings: {}, logs: {}, loadedMonths: [], queue: [], loaded: false, lastError: null })
}

// ---------- 自動同步時機 ----------

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flush())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (state.queue.length) void flush()
    // 回到 App 超過 1 分鐘就重新讀一次，其他裝置的修改才看得到
    else if (Date.now() - lastRefresh > 60_000) void refresh()
  })
}

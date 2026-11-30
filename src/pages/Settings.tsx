import { useState } from 'react'
import { PageHeader } from '../components/ui'
import { clearToken, loadConfig, saveConfig } from '../lib/config'
import { checkConnection, createDataBranch, type ConnectionInfo } from '../lib/github'
import { go } from '../lib/route'
import { SEED_PRODUCTS } from '../lib/seed'
import { logsCsv, productsCsv, saveCsv } from '../lib/csv'
import { ymd } from '../lib/date'
import { CATEGORY_ICON, MASCARA_PAO, PAO_DEFAULT, categoryRank, defaultPao } from '../lib/types'
import { clearLocalData, flush, getState, loadAllMonths, refresh, setSettings, upsertProduct, useStore } from '../lib/store'

export default function SettingsPage({ firstRun }: { firstRun: boolean }) {
  const s = useStore()
  const [exporting, setExporting] = useState(false)
  const initial = loadConfig()
  const [owner, setOwner] = useState(initial.owner)
  const [repo, setRepo] = useState(initial.repo)
  const [token, setToken] = useState('')
  const [info, setInfo] = useState<ConnectionInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const hasToken = !!initial.token
  // 產品庫裡還沒有的預設產品（用 id 判斷，匯入過就不再顯示）
  const [seedDone, setSeedDone] = useState(() => localStorage.getItem('bl:seed-imported') === '1')
  const pendingSeed = seedDone ? [] : SEED_PRODUCTS.filter((x) => !s.products.some((p) => p.id === x.id))

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const saveAndCheck = () =>
    run(async () => {
      const t = token.trim() || initial.token
      if (!t) {
        setMsg('請貼上 Token')
        return
      }
      saveConfig({ owner: owner.trim(), repo: repo.trim(), token: t })
      setToken('')
      const r = await checkConnection()
      setInfo(r)
      if (r.repoOk && r.canPush && r.dataBranch) {
        await refresh()
        if (firstRun) go('/today')
      }
    })

  const initBranch = () =>
    run(async () => {
      await createDataBranch()
      const r = await checkConnection()
      setInfo(r)
      if (r.dataBranch) {
        await refresh()
        setMsg('data 分支建立完成')
      }
    })

  const logout = () => {
    clearToken()
    clearLocalData()
    setInfo(null)
    go('/settings')
    location.reload()
  }

  return (
    <>
      <PageHeader
        title="設定"
        left={
          !firstRun && (
            <button className="text-sm text-stone-500" onClick={() => go('/today')}>
              ‹ 返回
            </button>
          )
        }
        right={<span />}
      />
      <div className="space-y-5 px-4 pb-8">
        {firstRun && (
          <div className="card space-y-2 p-4 text-sm leading-relaxed">
            <p className="text-base font-bold">歡迎使用美妝消耗日曆 ✨</p>
            <p>資料會存在你自己的 GitHub repo（data 分支）。第一次使用請貼上 Fine-grained Token：</p>
            <ol className="list-decimal space-y-1 pl-5 text-stone-500 dark:text-stone-400">
              <li>GitHub → Settings → Developer settings → Fine-grained tokens</li>
              <li>Repository access 只選 {owner}/{repo}</li>
              <li>Permissions → Contents 選 Read and write</li>
              <li>設定到期日（例如 1 年）</li>
            </ol>
          </div>
        )}

        <section className="card space-y-3 p-4">
          <h2 className="font-bold">GitHub 連線</h2>
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="label">帳號</span>
              <input className="field" value={owner} onChange={(e) => setOwner(e.target.value)} autoCapitalize="none" />
            </label>
            <label>
              <span className="label">Repo</span>
              <input className="field" value={repo} onChange={(e) => setRepo(e.target.value)} autoCapitalize="none" />
            </label>
          </div>
          <label className="block">
            <span className="label">Token {hasToken && '（已儲存，留空代表沿用）'}</span>
            <input
              className="field font-mono text-sm"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={hasToken ? '••••••••' : 'github_pat_…'}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <button className="btn btn-primary w-full" onClick={saveAndCheck} disabled={busy}>
            {busy ? '檢查中…' : hasToken ? '儲存並檢查連線' : '連線'}
          </button>

          {info && (
            <div className="space-y-2 rounded-xl bg-stone-50 p-3 text-sm dark:bg-white/5">
              <div>{info.repoOk ? '✅' : '❌'} Repo 存取</div>
              {info.repoOk && <div>{info.canPush ? '✅' : '❌'} 寫入權限</div>}
              {info.repoOk && <div>{info.dataBranch ? '✅' : '⚠️'} data 分支</div>}
              <p className="text-stone-500">{info.message}</p>
              {info.repoOk && info.canPush && !info.dataBranch && (
                <button className="btn btn-soft w-full" onClick={initBranch} disabled={busy}>
                  建立 data 分支
                </button>
              )}
            </div>
          )}
          {msg && <p className="text-sm text-red-500">{msg}</p>}
        </section>

        {hasToken && (
          <section className="card space-y-3 p-4 text-sm">
            <h2 className="text-base font-bold">同步狀態</h2>
            <div className="flex justify-between">
              <span className="text-stone-500">待送出的變更</span>
              <span className="font-semibold">{s.queue.length} 筆</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">上次同步</span>
              <span>{s.lastSyncedAt ? new Date(s.lastSyncedAt).toLocaleTimeString('zh-TW') : '—'}</span>
            </div>
            {s.lastError && <p className="rounded-lg bg-amber-50 p-2 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">{s.lastError}</p>}
            <div className="flex gap-2">
              <button className="btn btn-ghost flex-1" onClick={() => void flush()} disabled={s.syncing || !s.queue.length}>
                {s.syncing ? '同步中…' : '立即送出'}
              </button>
              <button className="btn btn-ghost flex-1" onClick={() => void refresh()} disabled={s.loading}>
                {s.loading ? '讀取中…' : '重新讀取'}
              </button>
            </div>
          </section>
        )}

        {hasToken && s.loaded && (
          <section className="card space-y-3 p-4 text-sm">
            <h2 className="text-base font-bold">流程與匯出</h2>
            <button className="btn btn-ghost w-full justify-between" onClick={() => go('/routines')}>
              <span>🧴 流程管理</span>
              <span className="text-stone-400">{s.routines.length} 組 ›</span>
            </button>
            <p className="text-stone-500">匯出成 CSV，可以用 Excel、Numbers 或 Google 試算表打開，也可以當備份。</p>
            <div className="flex gap-2">
              <button
                className="btn btn-ghost flex-1"
                onClick={() => void saveCsv(`美妝產品_${ymd()}.csv`, productsCsv(s.products))}
              >
                產品（{s.products.length}）
              </button>
              <button
                className="btn btn-ghost flex-1"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true)
                  try {
                    await loadAllMonths()
                    const st = getState()
                    await saveCsv(`打卡紀錄_${ymd()}.csv`, logsCsv(st.logs, st.products))
                  } finally {
                    setExporting(false)
                  }
                }}
              >
                {exporting ? '讀取中…' : '打卡紀錄'}
              </button>
            </div>
          </section>
        )}

        {hasToken && s.loaded && <PaoDefaults />}

        {hasToken && s.loaded && pendingSeed.length > 0 && (
          <section className="card space-y-3 p-4 text-sm">
            <h2 className="text-base font-bold">匯入現有產品</h2>
            <p className="text-stone-500">
              預先整理好的 {pendingSeed.length} 項產品（防曬、妝前、素顏霜等），匯入後都是「使用中」，之後可以再逐一編輯、補照片。
            </p>
            <button
              className="btn btn-soft w-full"
              onClick={() => {
                pendingSeed.forEach((p) => upsertProduct(p, true))
                localStorage.setItem('bl:seed-imported', '1')
                setSeedDone(true)
                go('/products')
              }}
            >
              匯入 {pendingSeed.length} 項產品
            </button>
          </section>
        )}

        {hasToken && (
          <section className="card space-y-3 p-4 text-sm">
            <h2 className="text-base font-bold">登出</h2>
            <p className="text-stone-500">
              清除這支手機上的 Token 和快取。
              {s.queue.length > 0 && <b className="text-red-500"> 還有 {s.queue.length} 筆變更沒送出，登出會遺失！</b>}
            </p>
            <button className="btn btn-danger w-full" onClick={logout}>
              登出／清除 Token
            </button>
          </section>
        )}

        <p className="text-center text-xs text-stone-400">美妝消耗日曆 · Phase 1</p>
      </div>
    </>
  )
}

const MASCARA_KEY = '染眉膏・睫毛膏'
const MONTH_OPTIONS = [3, 6, 9, 12, 18, 24, 30, 36]

/** 各類別開封期限預設：改了會同步到其他裝置；可一鍵套用到現有產品 */
function PaoDefaults() {
  const s = useStore()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState('')
  const cur = s.settings.pao_defaults ?? {}
  const rows: [string, number][] = [
    ...Object.keys(PAO_DEFAULT)
      .sort((a, b) => categoryRank(a) - categoryRank(b))
      .map((c) => [c, cur[c] ?? PAO_DEFAULT[c]] as [string, number]),
    [MASCARA_KEY, cur[MASCARA_KEY] ?? MASCARA_PAO],
  ]
  const change = (k: string, v: number) => setSettings({ pao_defaults: { ...cur, [k]: v } })

  // 還沒開封或使用中、不是照商品標示填的、跟預設不同的
  const outdated = s.products.filter(
    (p) => p.status !== 'finished' && !p.pao_from_spec && p.pao_months !== defaultPao(p.category, p.name, s.settings),
  )
  const apply = () => {
    for (const p of outdated) upsertProduct({ ...p, pao_months: defaultPao(p.category, p.name, s.settings) }, false)
    setDone(`已更新 ${outdated.length} 項產品`)
  }

  return (
    <section className="card space-y-3 p-4 text-sm">
      <button className="flex w-full items-center justify-between" onClick={() => setOpen(!open)}>
        <h2 className="text-base font-bold">開封期限預設</h2>
        <span className="text-stone-400">{open ? '收起 ▴' : '展開 ▾'}</span>
      </button>
      <p className="text-stone-500">新增產品時會依類別自動帶入開封後可用幾個月。品名有「染眉膏」「睫毛膏」的固定用另一個設定。</p>
      {open && (
        <ul className="divide-y divide-stone-100 dark:divide-white/10">
          {rows.map(([k, v]) => (
            <li key={k} className="flex items-center justify-between py-1.5">
              <span>
                {k === MASCARA_KEY ? '🖌️' : (CATEGORY_ICON[k] ?? '📦')} {k}
              </span>
              <select className="field w-28 py-1.5 text-sm" value={v} onChange={(e) => change(k, Number(e.target.value))}>
                {[...new Set([...MONTH_OPTIONS, v])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m} 個月
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
      {outdated.length > 0 ? (
        <button className="btn btn-ghost w-full" onClick={apply}>
          把 {outdated.length} 項現有產品改成類別預設
        </button>
      ) : (
        <p className="text-xs text-stone-400">{done || '現有產品都已經符合預設（照商品標示填的不會被改）。'}</p>
      )}
      <p className="text-xs text-stone-400">照商品包裝或官網標示填的期限會保留；要改單一產品，到產品的編輯頁。</p>
    </section>
  )
}

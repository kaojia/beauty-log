# 美妝消耗日曆 beauty-log

手機優先的 PWA：每天早晚打卡用了哪些保養／彩妝品、月曆看使用紀錄、追蹤空瓶、防重複購買。
資料全部存在這個 repo 的 `data` 分支（JSON + 圖片），程式碼在 `main`。

- 網址：https://kaojia.github.io/beauty-log/
- 規格：[SPEC.md](SPEC.md)

## 目前進度

- [x] **Phase 1**：PWA、Token 設定頁、GitHub 讀寫模組（sha 衝突重試、離線佇列）、產品庫 CRUD（手動上傳圖片）、今日打卡、月曆
- [x] **Phase 2**：自動抓產品圖（`scripts/fetch_images.py` + `fetch-images.yml`，data 與 main 各一份）
- [ ] Phase 3：~~空瓶流程與統計~~（已完成）、防重複提醒、購物前查詢、流程模板管理
  - [x] 產品頁「我用完了」→ 記用完日、會不會回購、用了不舒服 → 同類別有囤貨就問要不要開封下一瓶
  - [x] 囤貨產品頁「開封使用」
  - [x] 「過期丟掉」：移到空瓶、標示 🗑️，不算進空瓶數與平均使用天數
  - [x] 統計頁：今年／本月空瓶、開封期限提醒（30 天內或已過期）、各類別平均一瓶用幾天、空瓶牆
  - [x] 統計頁圖表：打卡熱力圖（近 20 週）、開封期限時間軸、唇彩／腮紅輪替（上次用是幾天前）、近 30 天最常用排行、各類別一週用幾天
  - [x] 購物前查詢（產品庫左上 🔍）：打品牌／品名／色號，列出使用中、囤貨、用過（含評價、不舒服標記）與同類別庫存；查不到就顯示「可以安心買」
  - [x] 新增產品時防重複提醒：同品牌且品名相近就跳出「手上已經有類似的產品」
  - [x] 流程管理（#/routines，設定頁也有入口）：早晚各可存多組、改名、排順序、加減產品；今日頁可選要套用哪一組、存成新的一組或覆蓋舊的
  - [x] 月曆選單一類別時，同一天用了兩樣就左右各半顯示
  - [x] 設定頁匯出 CSV（產品、打卡紀錄），iPhone 會開分享選單
  - [x] 產品庫「待補」篩選：缺開封日／價格／購買日／容量／圖片，可在列表上直接填（開封日有「同購買日」快捷）
  - [x] 開封期限依類別預設（設定頁可改、會同步）；品名有染眉膏／睫毛膏固定 6 個月；照商品標示填的（pao_from_spec）不會被「套用類別預設」覆蓋
  - [x] 產品庫：每個類別可收合（收合時顯示一排小縮圖），右上「全部收合／全部展開」；搜尋或篩選單一類別時自動展開
  - [x] 今日打卡：唇彩、腮紅預設收合，只顯示已勾選的；點標題展開／收合（記在這台裝置）
- [ ] Phase 4：條碼掃描、評價／過敏標記、待買清單、CSV 匯出

## 第一次設定（在 iMac 的「終端機」執行）

```bash
cd ~/Documents/3_個人開發/beauty-log
npm install
npm run dev          # 本機預覽：http://localhost:5173/beauty-log/
```

建立 GitHub repo 並推上去（需要先安裝 GitHub CLI：`brew install gh`，再 `gh auth login`）：

```bash
git init -b main
git add .
git commit -m "Phase 1: 打卡、月曆、產品庫"
gh repo create kaojia/beauty-log --public --source=. --push
```

開啟 GitHub Pages：repo → **Settings → Pages → Build and deployment → Source 選「GitHub Actions」**。
之後每次 push 到 `main`，`.github/workflows/deploy.yml` 會自動部署（約 1–2 分鐘）。

## 建立 Token

GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → Generate new token

| 設定 | 值 |
|---|---|
| Expiration | 自訂，例如 1 年 |
| Repository access | Only select repositories → `kaojia/beauty-log` |
| Permissions → Repository → Contents | **Read and write** |

其他權限都不用開。Token 只存在手機的 localStorage，不會寫進程式碼或 repo。

## 在手機上測試（Phase 1）

1. 手機 Safari 打開 https://kaojia.github.io/beauty-log/
2. 貼上 Token → 按「連線」。第一次會提示沒有 `data` 分支 → 按「建立 data 分支」
3. 分享 →「加入主畫面」，之後從主畫面開啟就是全螢幕 App
4. 測試項目：
   - **產品**：右下角 ＋ 新增產品，拍照或從相簿選圖 → 儲存。到 GitHub 的 `data` 分支看 `data/products.json` 和 `images/products/` 有沒有新 commit
   - **今日**：點產品圖勾選；切換早上／晚上；按「存成流程」後，隔天可用「套用早晨流程」一鍵勾選；用 ‹ › 或點日期補登過去
   - **月曆**：每格顯示縮圖，點一天看早晚明細；上方選單篩選單一產品，會標出用過的日子
   - **離線**：開飛航模式勾幾個產品 → 右上角顯示「N 筆待送」→ 關掉飛航模式後回到 App，會自動補送
   - **兩台裝置**：手機和電腦同時改同一天，後送出的會自動重新讀取、合併再寫入

右上角 ⚙︎ 進設定頁，可以看待送出筆數、手動同步、登出／清除 Token。

## 產品圖片原則

- 自動抓圖會標準化：裁掉四周背景、淺色底校正成純白、置中補成 600×600 正方形，產品長邊占畫面 80%。
- 挑圖優先順序：單一產品的官方商品圖（Olive Young 色號圖、品牌官網）＞ 電商商品圖；避開有促銷字樣、多件組合的封面圖。
- momo、酷澎、蝦皮常擋爬蟲：在手機長按商品圖 →「拷貝圖片網址」，貼進「商品網址」欄即可。
- 自己拍照：盡量用素色背景、產品置中，App 會壓縮後直接使用。

## 架構筆記

| 檔案 | 說明 |
|---|---|
| `src/lib/github.ts` | Contents API 讀寫（一律帶 Token、`?ref=data`、`cache: no-store`）、建立孤兒 `data` 分支 |
| `src/lib/store.ts` | 全域狀態、optimistic UI、離線佇列（localStorage）、依檔案批次寫入、409/422 重新讀取合併 |
| `src/lib/image.ts` | 前端壓縮圖片（最長邊 600px、品質 0.8、webp，iOS 不支援時改 jpg）、本機預覽快取 |
| `public/sw.js` | Service worker：頁面網路優先、assets 快取優先、產品圖先給快取；不攔截 api.github.com |
| `.github/workflows/deploy.yml` | 只在 `main` push 時部署 Pages |

- commit message：`log: 2026-11-29 AM`、`product: add 理膚寶水 B5 修復霜`。同一筆資料在 1 秒內的連續修改會合併成一個 commit。
- 圖片用 raw URL 顯示，新圖可能晚幾分鐘才在其他裝置出現（上傳的那台會先用本機預覽）。
- `npm run typecheck` 做型別檢查；`npm run build` 只打包（避免型別小問題卡住部署）。

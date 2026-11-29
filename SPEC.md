# 美妝消耗日曆 — 給 Claude Code 的開發規格

> 使用方式：在電腦上建一個新的 GitHub repo，把這份檔案放進去命名為 `SPEC.md`，然後對 Claude Code 說：「請閱讀 SPEC.md，先跟我確認『待確認事項』，再依照分階段計畫從 Phase 1 開始實作。」

---

## 1. 目標

一個**手機優先**的網頁 App（PWA，可加到主畫面），讓我：

1. 每天早晚打卡用了哪些保養／彩妝品
2. 在月曆上一眼看到每天用了哪些產品（顯示產品圖片）
3. 追蹤空瓶進度
4. 新增或購買產品前，提醒我是否已經有重複的東西

資料全部存在我自己的 GitHub repo（JSON + 圖片檔），不使用其他資料庫。

## 2. 技術架構

| 項目 | 選擇 | 原因 |
|---|---|---|
| 前端 | Vite + React + TypeScript | 生態成熟，Claude Code 熟悉 |
| 樣式 | Tailwind CSS | 手機版排版快 |
| 安裝形式 | PWA（manifest + service worker） | 手機主畫面一鍵開啟 |
| 資料儲存 | 同一個 repo 裡的 `data/` 資料夾 | 用 GitHub Contents API 讀寫 |
| 驗證 | GitHub Fine-grained Personal Access Token | 只授權這一個 repo 的 Contents 讀寫權限，第一次開啟時輸入，存在手機 localStorage |
| 網站部署 | 公開 repo + GitHub Pages（用 GitHub Actions 部署） | 免費、最簡單 |
| 資料分支 | 程式碼放 `main`，資料（`data/`、`images/`）放獨立的 `data` 分支 | 每次打卡的 commit 不會觸發網站重新部署，`main` 的歷史也保持乾淨 |
| 抓產品圖 | GitHub Actions + Python 腳本 | 瀏覽器有 CORS 限制，不能直接抓電商頁面，所以交給 Action 在伺服器端處理 |

### 資料寫入流程
- 前端用 GitHub Contents API（`GET/PUT /repos/{owner}/{repo}/contents/{path}`）讀寫 JSON。
- 每次 PUT 都要帶上最新的 `sha`；如果遇到 409 衝突，就重新讀取、合併後再送一次。
- 送出前先更新本機畫面（optimistic UI）；網路失敗時把變更存進 localStorage 佇列，恢復連線後自動補送。
- commit message 格式：`log: 2026-11-29 AM`、`product: add 理膚寶水 B5 修復霜`。
- 讀寫都走帶 Token 的 Contents API（`?ref=data`），不要讀 GitHub Pages 或 raw.githubusercontent 上的檔案。那兩個有 CDN 快取，剛打卡完重新整理可能還看到舊資料。
- 圖片可以直接用 raw URL 顯示（`https://raw.githubusercontent.com/{owner}/{repo}/data/images/...`），新圖晚幾分鐘出現沒關係。
- Pages 的部署 workflow 只在 `main` 有 push 時觸發。

## 3. 資料結構

```
data/
  products.json        # 產品庫
  routines.json        # 固定流程模板
  logs/2026-11.json    # 每月一個打卡檔，避免單一檔案過大
images/
  products/{product_id}.webp
```

### products.json
```json
[
  {
    "id": "p_20261129_a1b2",
    "name": "B5 全面修復霜",
    "brand": "理膚寶水",
    "category": "乳霜",
    "size": "40ml",
    "price": 450,
    "source_url": "https://...",
    "image": "images/products/p_20261129_a1b2.webp",
    "image_status": "pending | done | failed | manual",
    "status": "stock | in_use | finished",
    "purchased_at": "2026-11-01",
    "opened_at": "2026-11-10",
    "finished_at": null,
    "pao_months": 12,
    "barcode": "3337875597197",
    "rating": "repurchase | ok | never_again",
    "reaction": false,
    "notes": ""
  }
]
```
- `status`：`stock` = 囤貨未開封，`in_use` = 使用中，`finished` = 空瓶
- 類別預設清單（可自訂）：卸妝、洗面乳、化妝水、精華、乳液、乳霜、眼霜、防曬、面膜、底妝、唇彩、眼妝、身體保養、其他

### routines.json
```json
[
  { "id": "r_am", "name": "早晨流程", "slot": "AM", "product_ids": ["p_...", "p_..."] }
]
```

### logs/2026-11.json
```json
{
  "2026-11-29": {
    "AM": ["p_...", "p_..."],
    "PM": ["p_..."]
  }
}
```

## 4. 功能規格

### 4.1 今日打卡（首頁）
- 上方分成「早上 / 晚上」兩個分頁，依目前時間自動選擇
- 「套用早晨流程」按鈕一鍵勾選模板中的產品，再手動增減
- 以圖片格狀顯示所有 `in_use` 的產品，點一下切換勾選
- 可以補登或修改過去日期

### 4.2 月曆
- 月視圖，每一格顯示當天產品的縮圖（最多 4–6 張，超過顯示 +N）
- 點某一天 → 展開早晚明細
- 可以篩選單一產品 → 標出它被使用的日子

### 4.3 產品庫
- 依狀態分頁：使用中／囤貨／空瓶
- 新增產品：
  1. 貼上商品網址（Olive Young、蝦皮、momo 等）→ 存成 `image_status: pending`，由 GitHub Action 補圖
  2. 或直接從手機上傳／拍照 → 前端先壓縮成 webp（最長邊 600px、品質約 0.8）再 commit，標記為 `manual`
  3. 或貼上圖片網址（手機長按圖片 →「拷貝圖片網址」）
- 新增後還沒有圖時，顯示類別圖示當作佔位圖
- 產品詳細頁：累計使用次數、開封天數、距離 PAO 到期剩幾天

### 4.4 空瓶進度
- 「我用完了」按鈕 → `status: finished`，記錄 `finished_at`
- 如果同類別有 `stock` 的產品，提示「要開封下一瓶 ○○ 嗎？」
- 統計頁：
  - 今年／本月空瓶數
  - 空瓶牆（已用完產品的圖片牆，依月份分組）
  - 各類別平均一瓶用多少天（`finished_at − opened_at`）
  - 開封後超過 PAO 期限的產品清單（提醒我盡快用完或丟掉）

### 4.5 防重複購買提醒（重點功能）
- **新增產品時**：用品牌 + 名稱做模糊比對（正規化：轉成小寫、移除空白與容量字樣，例如「50ml」），只要找到 `stock` 或 `in_use` 的相似產品，就跳出提醒：「你已經有 ○○（囤貨中 1 瓶）」
- **同類別存量提醒**：例如化妝水已經有 1 瓶使用中 + 2 瓶囤貨，就顯示「化妝水庫存 3 瓶，預估可用 ○ 個月」（用該類別的平均使用天數推算）
- **購物前查詢頁**：一個搜尋框，在店裡或購物網站上輸入品名，立刻看到自己有沒有、還剩多少、上次用完是什麼時候
- 類別庫存門檻可以自訂（預設：同類別超過 2 瓶囤貨就提醒）
- **條碼掃描**：用手機相機掃產品條碼（先用 `BarcodeDetector` API，iOS Safari 不支援時改用 `@zxing/browser`）。
  - 新增產品時掃條碼，存進 `barcode` 欄位
  - 在店裡掃架上商品，比對自己的產品庫，馬上顯示「已擁有／曾經用完／標記不再回購」
  - 不需要串外部條碼資料庫，只比對自己的產品
- **評價與過敏標記**：空瓶時順便填寫「會回購／普通／不再買」，另外可以勾選「用了不舒服」。之後搜尋或掃到這些產品時，用醒目的顏色提醒。

### 4.6 待買清單
- 想買的東西先加進待買清單，加入時一樣跑重複比對
- 真的買了就一鍵轉成產品庫的 `stock`

### 4.7 匯出
- 設定頁可以把產品庫和打卡紀錄匯出成 CSV

## 5. GitHub Action：自動抓產品圖

`.github/workflows/fetch-images.yml`
- 觸發條件：push 時 `data/products.json` 有變動；另外保留 `workflow_dispatch` 可手動重跑
  - 注意：這份 workflow 要放在 `data` 分支（push 觸發只看被 push 分支裡的 workflow）；`main` 另放一份 `workflow_dispatch` + `schedule` 版本（見第 8 節）
- 執行 `scripts/fetch_images.py`：
  1. 找出所有 `image_status == "pending"` 且有 `source_url` 的產品
  2. 用一般瀏覽器的 User-Agent 請求頁面，依序找 `og:image` → `twitter:image` → JSON-LD 的 `image` 欄位
  3. 下載圖片，用 Pillow 縮成最長邊 600px 的 webp，存到 `images/products/{id}.webp`
  4. 成功 → `done`；失敗 → `failed`，並寫入 `image_error`
  5. 只有在檔案有變動時才 commit（`chore: fetch product images [skip ci]`）
- 每個請求之間間隔 2 秒以上，只抓我自己新增的單一商品頁，不做大量爬取
- 預期狀況：蝦皮很可能擋掉 GitHub Actions 的 IP，這時直接標成 `failed`；前端在產品卡片上顯示「圖片抓取失敗，點此上傳」

## 6. 介面原則
- 手機直式優先，主要按鈕放在拇指好按的下半部
- 底部導覽列：今日 / 月曆 / 產品 / 統計
- 介面語言：繁體中文
- 支援深色模式

## 7. 分階段計畫

**Phase 1 — 可以開始用的最小版本**
- 專案架構、PWA 設定、輸入 Token 的設定頁
- GitHub API 讀寫模組（含 sha 衝突處理、離線佇列）
- 產品庫 CRUD（先只做手動上傳圖片）
- 今日打卡 + 月曆視圖

**Phase 2 — 自動抓圖**
- GitHub Action + `fetch_images.py`
- 前端支援「貼網址新增」和顯示 pending/failed 狀態

**Phase 3 — 空瓶與防重複**
- 空瓶流程、統計頁、空瓶牆
- 重複產品比對、類別庫存提醒、購物前查詢頁
- 流程模板管理

**Phase 4 — 購物輔助**
- 條碼掃描（新增產品＋店內查詢）
- 評價與過敏標記、待買清單、CSV 匯出

每個 Phase 完成後，請告訴我如何在手機上測試，並更新 README。

## 8. 已確認事項（2026-11-29）

- 公開 repo + GitHub Pages。資料公開可讀，但沒有 Token 就不能寫入。
- repo：`kaojia/beauty-log`，網址 https://kaojia.github.io/beauty-log/
- 開發環境：iMac，專案在「文件/3_個人開發/beauty-log」
- `price` 照樣存進 repo。
- 要預先匯入現有產品，清單另外提供。
- **自動抓圖 workflow 的觸發方式（Phase 2）**：push 事件只會執行「被 push 的那個分支」裡的 workflow 檔，所以 `fetch-images.yml` 必須放進 `data` 分支，才會在 App 寫入 `data/products.json` 時被觸發（App 用 PAT 寫入，會正常觸發 workflow）。另外 `workflow_dispatch` 的手動按鈕只看預設分支，因此 `main` 也放一份，改成「手動 + 每天定時」執行，checkout `data` 分支處理，當作補漏。
- 手機上傳的圖片優先存 webp；iOS Safari 無法輸出 webp 時改存 jpg，`image` 欄位會記錄實際路徑。

## 9. 安全注意事項
- Token 只能是 Fine-grained、只授權這一個 repo、只開 Contents 讀寫權限，並設定到期日
- Token 絕對不可以寫進程式碼或 commit 進 repo
- 設定頁提供「登出／清除 Token」按鈕

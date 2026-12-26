# Adam OS
個人網站入口。使用 Node.js 24 與 npm。

- npm ci 安裝鎖定版本，npm run dev 啟動開發環境。
- npm run check、npm run lint、npm run build 執行驗收與打包。
- 在一個終端機執行 npm exec -- vite preview --port 3000，另一個執行 npm test。Playwright 預設開啟 /usr/bin/chromium，可用 CHROME 指定其他 Chromium。截圖存入 shots。
- python3 preview.py 可在上一層產生單檔展示版，不含 Service Worker。請用正式 HTTPS 網站長期保存資料。

## 開始使用
點未設定工具填入 HTTPS 網址，已設定的工具從「全部工具」右側鉛筆修改。首頁常用工具可左右滑動，點編輯後以星號收藏，拖動左側把手排序。「設定 → 管理工具」包含隱藏項目。分類內排序與收藏順序獨立，跨分類請改工具的分類欄位。

設定只存在本機瀏覽器。清除網站資料、換裝置、改網域或改用主畫面版時可能需要先匯出再匯入。備份為明文，勿包含任何敏感資訊。

## GitHub Pages 部署
1. 在 [Settings → Pages](https://github.com/dododo333334-sudo/adam_os/settings/pages) 的 Build and deployment 將 Source 設為 **GitHub Actions**。確認儲存庫允許執行 GitHub 官方 Actions。
2. 推送到 main，或在 [Actions → Deploy Adam OS](https://github.com/dododo333334-sudo/adam_os/actions/workflows/pages.yml) 選 Run workflow，選 main 執行。首次啟用前若曾失敗，請重新執行。
3. 工作流程以 Node.js 24 執行 npm ci、Lint、TypeScript 和 Vite 建置，僅發布 dist。等 build、deploy 都變綠後開啟 [Adam OS](https://dododo333334-sudo.github.io/adam_os/)。
4. 在全部工具、搜尋和設定頁重新整理，確認仍停在原頁。iPhone Safari 用分享選單「加入主畫面」。先連網載入完整頁面再測試離線。

本機開發與預覽也使用 /adam_os/，例如 http://localhost:3000/adam_os/ 。若更名，請同步調整 vite.config.ts 的 base、test.mjs 與 preview.py。分頁使用 #/tools、#/search、#/settings，不需要伺服器轉址。若看到 404，請先確認 Pages 來源、最近一次執行結果和網址大小寫。

GitHub Pages 為公開靜態網站。同一帳號 github.io 底下的專案共用瀏覽器來源，請勿保存機密。未來後端優先採用 Google Apps Script，資料優先存放於非公開的 Google Sheets，現階段僅使用 LocalStorage。

# 維護指引
先讀 README、DESIGN、ARCHITECTURE、API。介面用台灣繁體中文，維持 iPhone 優先。禁止填入猜測網址、示範摘要、金鑰或個人備份。
異動儲存格式前新增遷移與舊版匯入測試。圖示與色盤只在尾端追加，既有索引不可重排。
每次修改執行 README 的檢查與 Chromium 測試，檢閱四種尺寸及深淺色截圖。不要提交 dist、shots、.env 或本機資料。

## 健身中心

首頁、分類及搜尋的預設健身紀錄（t1）會開啟 #/fitness。從「開始訓練」前往原有網址，未填時開啟訓練誌今日頁。人體肌肉圖暫時留在原網站。四個分頁都能直接重新整理。離開健身中心或重新整理後，需重新連線。

正式資料預設停用。待 workout-map 的 fitness v1 已部署並確認存取權，建置時才提供 VITE_FITNESS_ENDPOINT（經確認的 Apps Script /exec 公開網址）。目前 Pages 工作流程未設定此值。只在畫面上輸入本人專用唯讀金鑰，切勿放入建置變數、網址、備份或儲存庫。使用資料前須實測跨來源及撤銷權限。

執行 npm test 後，在相同的 3000 預覽伺服器執行 node fitness.test.mjs。測試連線流程時，另執行 VITE_FITNESS_ENDPOINT=https://script.google.com/macros/s/mock/exec npm run dev -- --port 3001，再以 FITNESS_TEST_URL=http://localhost:3001/adam_os/ node fitness.test.mjs 測試。Playwright 攔截模擬請求，無需真實金鑰。

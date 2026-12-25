# Adam OS
個人網站入口。使用 Node.js 24 與 npm。

- npm ci 安裝鎖定版本，npm run dev 啟動開發環境。
- npm run check、npm run lint、npm run build 執行驗收與打包。
- 在一個終端機執行 npm exec -- vite preview --port 3000，另一個執行 npm test。Playwright 預設開啟 /usr/bin/chromium，可用 CHROME 指定其他 Chromium。截圖存入 shots。
- python3 preview.py 可在上一層產生單檔展示版，不含 Service Worker。請用正式 HTTPS 網站長期保存資料。

## 開始使用
點未設定工具填入 HTTPS 網址，已設定的工具從「全部工具」右側鉛筆修改。首頁常用工具可左右滑動，點編輯後以星號收藏，拖動左側把手排序。「設定 → 管理工具」包含隱藏項目。分類內排序與收藏順序獨立，跨分類請改工具的分類欄位。

設定只存在本機瀏覽器。清除網站資料、換裝置、改網域或改用主畫面版時可能需要先匯出再匯入。備份為明文，勿包含任何敏感資訊。

## Cloudflare Pages
1. Workers & Pages 建立 Pages 專案，連接 GitHub 的專案儲存庫，選擇正式分支。
2. 根目錄為 package.json 所在位置。建置指令 npm run build，輸出 dist，環境變數 NODE_VERSION 設為 24。
3. 也可用 Direct Upload 上傳 dist 內容的 ZIP，根層必須包含 index.html。若需要 Git 自動部署，建議一開始使用 Git 整合。
4. 於 HTTPS 網址檢查 manifest.webmanifest、sw.js 與重新載入。iPhone Safari 分享選單選「加入主畫面」。部署網址可能公開，私人存取請另設 Cloudflare Access 並檢查 pages.dev 與自訂網域。

# 維護指引
先讀 README、DESIGN、ARCHITECTURE、API。介面用台灣繁體中文，維持 iPhone 優先。禁止填入猜測網址、示範摘要、金鑰或個人備份。
異動儲存格式前新增遷移與舊版匯入測試。圖示與色盤只在尾端追加，既有索引不可重排。
每次修改執行 README 的檢查與 Chromium 測試，檢閱四種尺寸及深淺色截圖。不要提交 dist、shots、.env 或本機資料。

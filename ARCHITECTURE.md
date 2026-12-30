# 系統架構
Vite 打包純前端 React SPA，頁籤由 main.tsx 管理，以 hash 保留重新整理前的分頁。model.ts 定義 Zod schema、預設目錄、URL 白名單與本機讀取。編輯器 Editor.tsx 提交變更，main 的 save 合併狀態並寫入 adam-os.v1。寫入失敗時提醒使用者匯出。多分頁目前採最後寫入優先。
工具以 cat 指向分類 ID。groups 和 tools 的陣列順序決定顯示，favorites 獨立保存 ID。刪除分類連帶刪除工具及收藏，隱藏保留收藏關係。
src/shortcuts.ts 依預設工具 ID 與固定站內路徑產生捷徑，自訂網址優先。中心與額外分頁依分類動態建立，收藏只保存 ID。首頁及全部工具收合已整合的項目，搜尋和常用工具仍可直達分頁。交易查詢與帳戶子分頁由 hash 決定，重新整理及瀏覽器返回可還原位置。
src/ui 提供按鈕、對話框、鍵盤及指標排序。api.tsx 的摘要獨立請求、各自捕捉渲染錯誤。Workbox 只預快取靜態資源。GitHub Actions 將 dist 發布至 GitHub Pages 的 /adam_os/。未來優先由 Google Apps Script 驗證授權並讀寫 Google Sheets，不新增其他平台或付費依賴。

# 系統架構
Vite 打包純前端 React SPA，頁籤由 main.tsx 管理，重新整理回首頁。model.ts 定義 Zod schema、預設目錄、URL 白名單與本機讀取。編輯器 Editor.tsx 提交變更，main 的 save 合併狀態並寫入 adam-os.v1。寫入失敗時提醒使用者匯出。多分頁目前採最後寫入優先。
工具以 cat 指向分類 ID。groups 和 tools 的陣列順序決定顯示，favorites 獨立保存 ID。刪除分類連帶刪除工具及收藏，隱藏保留收藏關係。
src/ui 提供按鈕、對話框、鍵盤及指標排序。api.tsx 的摘要獨立請求、各自捕捉渲染錯誤。Workbox 只預快取靜態資源。public/_headers 定義 Pages 安全標頭。

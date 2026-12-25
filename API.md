# 資料契約
目前無遠端端點。JSON 備份包含 version 1、theme（系統、淺色、深色）、groups、tools、favorites。完整型別見 src/model.ts。匯入需通過 schema、ID 唯一性及參照檢查，再經使用者確認覆蓋。空網址代表尚未設定。HTTPS 限制無法判斷目的網站是否可信。
## 摘要
在 src/api.tsx providers 加入 summary({id,load,render})。id 對應 SummaryData 的九種鍵，load 接受 AbortSignal，回傳對應型別的 Promise。請檢查 HTTP 狀態、驗證回應、設定逾時，沒有資料時隱藏。移除註冊即停用。禁止將摘要存入備份。
## 雲端
Cloud 預留 session、load、save。未登入回傳 null。未來透過同源後端進行 Google OAuth，使用安全 HttpOnly Cookie，伺服器逐次檢查擁有者、權限和防偽請求。同步前增加修訂版與衝突處理。不要把憑證放在 VITE_ 變數或 LocalStorage。

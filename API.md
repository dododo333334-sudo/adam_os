# 資料契約
目前無遠端端點。JSON 備份包含 version 1、theme（系統、淺色、深色）、groups、tools、favorites。完整型別見 src/model.ts。匯入需通過 schema、ID 唯一性及參照檢查，再經使用者確認覆蓋。空網址代表尚未設定。HTTPS 限制無法判斷目的網站是否可信。
## 摘要
在 src/api.tsx providers 加入 summary({id,load,render})。id 對應 SummaryData 的九種鍵，load 接受 AbortSignal，回傳對應型別的 Promise。請檢查 HTTP 狀態、驗證回應、設定逾時，沒有資料時隱藏。移除註冊即停用。禁止將摘要存入備份。
## 雲端
Cloud 預留 session、load、save。未登入回傳 null。未來優先透過 Google Apps Script 存取私人 Google Sheets。上線前需驗證跨來源請求與 Google 身分授權，伺服器逐次檢查使用者與權限。不可公開試算表或開放匿名寫入。同步前增加修訂版與衝突處理。不要把憑證放在 VITE_ 變數或 LocalStorage。

## 健身中心
src/fitnessData.ts 以 text/plain POST 傳送 action=fitness、key、from、to 和 sections。範圍為台北今日往前 89 天至本週日。僅讀 menu、records、steps、body、health、reviews、settings、exercises。只在記憶體保存本次查詢結果，與首頁摘要及 JSON 備份分開。partial 依 unavailable 區分缺表和空資料，驗證失敗時清除現有畫面。訓練以 ID 去重，排除熱身和空槓，單邊重量計兩側，磅換算公斤。未串接歷史有氧及進階分析。

### 歷史訓練
初次查詢使用近 90 天至本週日的範圍。使用者可逐次向前查詢 365 天，只請求 records，截止日是已載入起日的前一天。依 ID 去重，保留原始重量及單位，容量以 kg 統一呈現。每日任一組缺重量或單位時當日總量留空。課表與實績分開計數。別名取自動作資料庫的「舊名稱（以｜分隔）」，無資料時以內建對照補足。未分類動作保留明細，不推測肌群。

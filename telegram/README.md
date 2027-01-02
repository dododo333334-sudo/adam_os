# Adam OS 私人跨中心通知

在既有且僅本人可編輯的 HomeStock Apps Script 專案新增獨立檔案。GitHub Pages 不執行此排程。不要把這份程式貼入財務 API，不用更新 HomeStock 網頁部署或重跑 setupNotify。

1. 直接使用本目錄的 AdamNotifications.gs，或在 Adam OS 根目錄執行 `npm ci`、`node telegram/test.mjs` 和 `node telegram/build.mjs`。把 AdamNotifications.gs 貼到私人「家庭庫存」綁定專案的同名新檔，保留 Code.gs。只在私人副本設定來源。
2. 沿用原指令碼屬性 TELEGRAM_BOT_TOKEN 和 TELEGRAM_CHAT_ID。其他四個屬性如下，值皆為試算表 ID。不要將私人安裝檔、網址、ID 或權杖提交到 GitHub。
   - ADAM_HOUSE_ID 對應家電與居家維護
   - ADAM_JET_ID 對應 JET SL 加油與保養
   - ADAM_LEDGER_ID 對應記帳本
   - ADAM_SETTINGS_ID 對應財務設定
3. 用本人帳號執行 setupAdamNotifications 一次。它會向 Telegram 查驗原收件人是私聊，唯讀檢查四份表，成功才安裝每日約 09:15（台北時間）排程。排程綁定該收件人，變更須重新設定。執行 previewAdamNotifications 僅檢查並顯示數量，兩者都不傳訊。checkAdamNotifications 會實際推播，stopAdamNotifications 只移除此通知排程。

每次只推播有新增項目的類別、筆數和固定網站連結，不含動態網址、交易明細或金額。首次會列出當下所有符合條件的項目。以事件識別摘要去重，失敗來源保留上次狀態，其他來源仍能通知。保固剩 30 天內、家電到期、JET SL 達里程、信用卡問題或到期前 7 天與消費異常沿用網站規則。信用卡到期當日及逾期各可再提醒一次。讀取試算表中的資料，不包含本機草稿、網站分頁已讀狀態或尚未接入的對帳付款。已讀與 Telegram 送達狀態分開。舊版卡費轉帳以配對推定，未讀取網頁編輯器的配對中繼資料，預估帳單以銀行實際資料為準。

測試使用模擬試算表、時間、Telegram 和觸發器，不會異動正式資料。修改網站規則後重新建置及更新 Apps Script 副本。

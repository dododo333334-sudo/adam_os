# Adam OS 正式帳本唯讀版

請使用有權讀取帳本的本人 Google 帳號。此流程不共用隔離測試的指令碼屬性，不修改原記帳網站、帳本或舊部署，不需要新增工作表或排程。

## 只做一次的 Google 設定

1. 開啟 https://script.google.com/home ，新增獨立專案「Adam OS Finance Readonly」。不要從帳本的擴充功能進入。不要加入其他編輯者。
2. 左側齒輪「專案設定」勾選顯示 appsscript.json。GCP 專案按「變更專案」，輸入 131502864873，核對 Adam OS Finance Test。使用同一個 OAuth 用戶端與現有 API，無須申請新用戶端。若仍在測試模式，確認這個帳號已列為測試使用者。
3. 回到編輯器，用 ZIP 的 Finance.gs 完整取代預設程式碼，用 appsscript.json 完整取代資訊清單。儲存後應只有一個 financeRead 入口與 Sheets v4 服務。不需要按執行。
4. 回到「專案設定」最下方的「指令碼屬性」，新增並儲存下列五筆。只在 Google 編輯器填入，請勿傳送屬性值或截圖。

| 名稱 | 值 |
| --- | --- |
| FINANCE_USER | 本人登入 Google 使用的主要電子郵件 |
| FINANCE_KEY_SHA256 | 若既有財務金鑰從未外洩，從本人專用測試專案複製同名屬性的 64 位小寫摘要。請勿填入金鑰原文 |
| FINANCE_SHEET_ID | 正式記帳試算表網址中 /d/ 和 /edit 之間的 ID |
| FINANCE_ENVIRONMENT | LIVE_READONLY |
| FINANCE_ACTIONS | dashboard |

5. 右上「部署 → 新增部署 → 選取類型 → API 執行檔」。確認僅限自己，按部署。只需提供這個新版本的公開部署 ID。不要提供金鑰、憑證、帳本 ID、信箱或摘要。
6. 發布後從 Adam OS 財務中心連線。Google 會要求電子郵件及該帳號所有試算表的唯讀權限，若出現編輯、管理或其他權限請取消。只有本人和正確金鑰可讀取指定帳本。核對「正式帳本 · 唯讀」、已知月份、帳戶與出勤，按鎖定後資料應清空。停止服務可封存這個獨立部署。

## 開發與發布

執行 `node finance-script/execution/build.mjs --live`，只使用 finance-executable/live 下兩個檔案。未加 --live 仍產生隔離版，兩個版本互相拒絕對方的環境設定。前端建置只傳入公開 API 執行檔 ID 至 `VITE_FINANCE_LIVE_DEPLOYMENT_ID`，禁止傳入試算表 ID 或任何私密值。不要將隔離部署 ID 設為正式部署。未啟用共用來源裝置記憶，30 分鐘固定鎖定。

對正式版僅查詢明細 A:I、帳戶 A:G、出勤 A:B。台北或 Etc/GMT 的日曆日照原日期讀取，不轉移到前後一天。支援整數日期序號、YYYY-MM-DD、布林出勤及「有」。同月不相交的未記日期區間只加總天數，跨月或重疊標示待確認。未建立的預算、資產歷史及其他來源保持缺資料。帳戶餘額為目前值，並非查詢月份的月底快照。

測試方式見 README.md 的 3003 測試流程。將建置環境變數改為 `VITE_FINANCE_LIVE_DEPLOYMENT_ID=isolatedReadOnlyFixture`，並執行 `FINANCE_LEDGER_BROWSER=1 node finance.test.mjs`。只使用記憶體內的虛構資料。

# 第四階段 · Google 試算表唯讀實機驗收

保留 Adam OS 的 `/adam_os/#/finance` 與原導覽。使用者已在 Adam OS Finance Test 回報隔離試算表唯讀驗收通過（2032 年 2 月，出勤 1 天、支出 74 元、測試錢包 926 元）。完整介面連上 Google 後的月份切換與資料變動仍待實機確認。本機六頁測試使用模擬 Google 服務。這份指引只適用於隔離測試，無須變更正式部署、既有排程、健身中心或原記帳網站。

## 1. 核對 Google Cloud

1. 在 [Google Cloud Console](https://console.cloud.google.com/home/dashboard?project=adam-os-finance-test) 選取 **Adam OS Finance Test**，專案 ID `adam-os-finance-test`，專案編號 `131502864873`。在「API 和服務 → 程式庫」確認啟用 **Google Apps Script API** 和 **Google Sheets API**。在 [Apps Script 使用者設定](https://script.google.com/home/usersettings) 如有需要才開啟 Apps Script API。這個開關涉及允許已授權應用程式存取指令碼專案，無須授予本站管理專案權限。
2. 在「Google Auth Platform → 用戶端」選取既有網頁應用程式 `131502864873-vmdbssq3sp0sap0j5b31boj7092q4uik.apps.googleusercontent.com`。已授權的 JavaScript 來源為 `https://dododo333334-sudo.github.io` 與 `http://localhost:3010`。兩者都不帶路徑、井號或尾斜線。使用彈出式授權，不填回呼網址、不複製 Client Secret。
3. 在「目標對象」維持測試狀態，外部測試應用程式將隔離專案擁有者加入測試使用者。在「資料存取權」核對下表。若現有專案也提供其他服務，不要刪除其權限或調整正式設定。建議使用只能看到虛構資料的隔離帳號。

| 此版本要求的 scope | Google 同意畫面的權限意義 |
| --- | --- |
| `https://www.googleapis.com/auth/userinfo.email` | 查看 Google 帳號主要電子郵件地址，供伺服器比對身分。沒有 Gmail 信件內容權限 |
| `https://www.googleapis.com/auth/spreadsheets.readonly` | 查看該帳號可存取的**所有** Google 試算表。可讀取資料，不能編輯、建立或刪除試算表 |

Google 實際用語與是否再次顯示同意畫面取決於語系和既有授權。這是讀取指定既有試算表所採用的唯讀範圍。OAuth 無法藉試算表 ID 縮小到單一檔案。腳本僅開啟屬性指定的表，取得權杖者仍可能直接呼叫 Sheets API 讀取其他試算表。故應隔離帳號，避免授權可存取正式帳本的帳號。沒有要求 Drive、試算表寫入或管理指令碼的 scope。GIS 關閉合併過去授權，接受 email 別名與 Google 附加的 openid，缺少必要權限或帶入其他範圍就拒絕連線。看到編輯權限請取消，核對是否混入舊初始化腳本、舊授權或選錯用戶端。

## 2. 準備唯一可呼叫的服務

在分支 `feat/finance-phase-one` 的儲存庫根目錄使用 Node 24 執行以下指令。若已取得本版產出的兩個檔案，可以直接核對內容。

```sh
npm ci
node finance-script/execution/build.mjs
node finance.test.mjs
```

產生的 `finance-executable/` 不進 Git。建置器從 Code.gs、Portfolio.gs 依白名單取出共用讀取與計算函式，放入唯一的全域函式 `financeRead`。只有以下檔案可以放進待部署版本。

- `Finance.gs` 完整可貼入編輯器的程式。不要單獨貼模板 `execution/Entry.gs`。
- `appsscript.json` 使用 V8、Asia/Taipei、Sheets v4 進階服務、兩個明示範圍、`executionApi.access = MYSELF`。

在 Apps Script **隔離專案**的「專案設定 → Google Cloud Platform (GCP) 專案」核對專案編號為 `131502864873`。前端 OAuth 用戶端與 API 執行檔必須共用這個標準 Cloud 專案。匯入 ZIP 不會改變專案綁定。請勿沿用先前專案的測試網頁或部署 ID。先核對目前部署是否綁定既有版本，並備份測試程式。指令碼屬性在同專案各版本之間共用，若修改會影響任何既有服務，請停止，改用獨立隔離的 API 執行檔專案並沿用同一 Cloud 專案。不要在正式專案操作。

在專案設定勾選顯示資訊清單，讓待部署的程式只包含上述兩個檔案。確認「服務」有 Sheets v4，函式選單只見 financeRead。不可混入固定範例、原始 Code.gs、Portfolio.gs、Sandbox.gs、Web App、編輯器初始化或快照函式。不要直接從編輯器手動執行沒有參數的 financeRead。現有虛構試算表已建立，不要重跑初始化或建立觸發條件。

若日後需從空白重建虛構表，只能在沒有任何部署、沒有試算表 ID 的隔離編輯器使用 `Code.gs`、`Portfolio.gs`、`sandbox/Sandbox.gs` 和 `sandbox/appsscript.json`。此管理流程有試算表寫入權限。先設下表的使用者、摘要及查詢清單，執行 createFinanceSandbox、previewFinance，核對原始欄位後依序執行 initializeFinance、initializePlanning、initializePortfolio、verifyFinanceSandbox。不得把管理流程部署為 API。僅將新虛構表的 ID 交給唯讀執行檔。

## 3. 指令碼屬性與部署

在隔離專案的「專案設定 → 指令碼屬性」核對下列內容。不要將任何值貼進議題、截圖、網址或日誌。

| 屬性 | 要求 |
| --- | --- |
| FINANCE_USER | 本人隔離 Google 帳號的完整主要電子郵件，須與執行及有效使用者完全一致 |
| FINANCE_KEY_SHA256 | [金鑰設定](SECURITY.md)所產生的 64 位小寫摘要，保留單一金鑰。禁止貼原文 |
| FINANCE_SHEET_ID | 已完成初始化的虛構試算表 ID，非完整網址。先人工確認表名、權限、時區 Asia/Taipei |
| FINANCE_ENVIRONMENT | `SANDBOX`，大小寫須一致 |
| FINANCE_ACTIONS | `month,dashboard`，缺漏或混入寫入操作時拒絕 |
| FINANCE_SNAPSHOT_ENABLED | 必須不存在，空字串也會拒絕 |

`SANDBOX` 是設定保護，無法自動辨認資料真假。請由擁有者確認 ID。不要提供正式帳本的存取權。使用「部署 → 新增部署 → API 執行檔」，限定**只有我自己**，建立新的固定版本，記下該版本的 **部署 ID**。不要編輯舊部署、不要使用固定範例 ID、指令碼 ID、Cloud 專案編號或 /exec 網址。若介面只允許覆蓋現有部署，停止操作並隔離測試執行檔。

## 4. 從本機驗收此分支

本機在儲存庫根目錄執行，請替換部署 ID。此 ID 與 OAuth Client ID 都是公開識別碼。禁止把財務金鑰、摘要、Access Token、Client Secret、信箱或試算表 ID 放進前端。未設定部署 ID 時，介面顯示「尚未設定連線」。

```sh
VITE_FINANCE_DEPLOYMENT_ID='替換為新唯讀部署ID' npm run build
npm exec -- vite preview --host localhost --port 3010 --strictPort
```

1. 在電腦開啟 [本機財務中心](http://localhost:3010/adam_os/#/finance)。點月份選擇 2032 年 2 月，點連線，在 Google 彈窗選測試帳號，確認權限。若取消、拒絕或關閉，應可重試且無財務資料。
2. 輸入錯誤的測試金鑰應拒絕。重新連線並輸入正確測試金鑰，核對預算出勤 **1 天**、分析支出 **74 元**、帳戶「測試錢包」餘額 **926 元**。空白來源保持資料不足。切換月份及六個頁面（總覽、分析、預算、帳戶、對帳、顧問），所有編輯動作均不可用。
3. 若要證明即時讀取，可由擁有者在可拋棄的虛構副本手動變更一筆項目名稱，按更新後核對，再復原並重新整理。這個動作不透過網站寫入。也可核對另一個已有不同資料的月份。確認試算表版本紀錄沒有來自 API 的修改。
4. 測試錯誤帳號、撤銷權限、斷線、手動鎖定、重新整理及固定 30 分鐘鎖定。權杖提早失效會要求重新授權。授權失敗應清空資料。不要匯出 HAR、複製請求或截取含憑證的畫面。
5. [裝置驗證](SECURITY.md)需另行審核完整來源。可在安全的測試環境於建置時額外指定 `VITE_FINANCE_DEVICE_ORIGIN=http://localhost:3010`。未指定時使用手動輸入。舊端點的加密紀錄需重新註冊。iPhone 無法用手機的 localhost 連到電腦。須待核准的 HTTPS 測試來源具備此分支與新部署 ID 後，分別在 Safari、主畫面 PWA 驗證彈窗返回、PRF、鎖定及清除。

原站 [Adam OS 財務中心](https://dododo333334-sudo.github.io/adam_os/#/finance) 由 main 自動發布，設定 `VITE_FINANCE_EDIT_DEPLOYMENT_ID` 時使用[共用帳本編輯版](EDIT.md)，清空後重新建置即可改用[正式唯讀設定](LIVE.md) 的 `VITE_FINANCE_LIVE_DEPLOYMENT_ID`。隔離測試請在本機進行。GitHub Pages 共用來源未開放裝置記憶。

## 5. 排查與停止

- 授權服務無法載入或彈窗遭擋，先檢查網路、瀏覽器彈窗政策、用戶端、完整來源及測試使用者。由使用者重新點擊授權。
- 401 或權杖已過期，重新授權。403 或無查詢權限，核對 API 啟用、專案一致、部署擁有者、範圍和屬性。404 或版本不符，核對新 API 執行檔 ID 與版本後重建前端。
- 身分或金鑰不符時，僅在本機核對帳號與摘要。資料讀取失敗時，核對 Sheets v4、該帳號的讀取權、試算表時區、欄名及[資料字典](README.md)。若傳輸失敗，不改成匿名、no-cors 或跨站 Cookie。
- 停用時中斷各瀏覽器的連線，必要時封存本次隔離部署。不要調整共用正式屬性或其他部署。裝置清除與 Google 的第三方授權撤銷分開管理。

[Google Token Model](https://developers.google.com/identity/oauth2/web/guides/use-token-model) · [執行 Apps Script](https://developers.google.com/apps-script/api/how-tos/execute) · [scripts.run](https://developers.google.com/apps-script/api/reference/rest/v1/scripts/run) · [Sheets 權限](https://developers.google.com/workspace/sheets/api/scopes)

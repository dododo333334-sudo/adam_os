# Adam OS 共用帳本可編輯版

## 從舊編輯版升級至 Google 登入

1. 先備份原始程式並記下部署版本。執行 `node finance-script/execution/build.mjs --edit`。在原本獨立財務專案用 finance-executable/edit/Finance.gs 完整取代舊 Finance.gs。原編輯版的 appsscript.json、Google Cloud 專案和指令碼屬性均不需變更。請勿操作帳本綁定的專案。
2. 在「部署 → 管理部署作業」選取目前 Pages 使用的可編輯 API 執行檔，按鉛筆，選「新版本」並部署，保留原 ID，僅限本人。儲存檔案不會更新固定版本。新前端和舊 API 互不相容，切換期間暫停操作，接著發布配套前端。
3. 重新整理原站，按「連線」後選擇本人 Google 帳號。核對近期帳務、連續換月、手動更新與鎖定。原正式資料無須搬移。不要為了驗收新增正式交易。
4. 如需回復，將前端和編輯 API 同時退回前一版本。若改用唯讀模式，唯讀端點也必須使用新版的 adam-ledger-readonly-v2，不能直接搭配舊的唯讀部署。

以下測試流程只用虛構資料。正式部署請見文末，請勿覆蓋現有唯讀部署或調整秘書長排程。

## 第一次設定

1. 以只能存取虛構資料的 Google 測試帳號開啟 https://script.google.com/home ，新增獨立專案「Adam OS 記帳驗收」。使用先前的虛構試算表，確認其中有「明細、帳戶、出勤」三頁及原有表頭。建議先複製虛構表，以便用完後捨棄副本。轉帳測試需要兩個帳戶。
2. 在「專案設定」顯示 appsscript.json，將 GCP 專案綁定至 131502864873。沿用原 OAuth 用戶端，確認測試使用者名單包含此帳號。在 Google Auth Platform 的「資料存取權」檢查 spreadsheets 與 userinfo.email。保留原唯讀範圍供原站使用。
3. 用包內的 Finance.gs 取代預設程式，appsscript.json 取代資訊清單，儲存。確認 Sheets v4 已啟用，只有 financeRead 一個入口。它保留原函式名，依動作授權讀寫。不要混入原始碼、測試初始化程式或其他服務。
4. 在「專案設定 → 指令碼屬性」自行填以下五筆。請勿提供截圖、帳號、帳本 ID 或 OAuth 權杖。

| 名稱 | 值 |
| --- | --- |
| FINANCE_USER | 本人測試帳號主要電子郵件 |
| FINANCE_SHEET_ID | 只填虛構帳本副本的 ID，網址 /d/ 和 /edit 之間的部分 |
| FINANCE_ENVIRONMENT | LIVE_EDIT |
| FINANCE_ACTIONS | dashboard |
| FINANCE_SETTINGS_ACTIONS | saveBudget,saveGoal,confirmFixed,saveAccount,saveCard,saveBill,saveLoan,savePayment,saveEntry,deleteEntry,restoreEntry,saveDay |

LIVE_EDIT 代表可編輯執行檔，不會自動辨別帳本真偽，請再次確認 ID。不要填 FINANCE_SETTINGS_ID，首次有效寫入時程式會建立「Adam OS 財務設定」並自行記錄。請勿設定 FINANCE_SNAPSHOT_ENABLED。若已建立設定檔後中斷，先核對是否已經產生檔案及 ID，勿重複提交。

5. 「部署 → 新增部署 → API 執行檔」，僅限本人。複製新部署 ID。請勿覆蓋正式唯讀部署或建立排程。
6. Windows 解壓縮後關掉舊本機伺服器，執行 Start-Windows.cmd（需 Python 3.9 以上）。只在命令視窗貼上新的公開部署 ID。用新的無痕視窗開啟 http://localhost:3010/adam_os/#/finance ，選 2032 年 2 月。連線時確認使用測試帳號，授權後直接開啟。使用完畢中斷連線、關閉無痕視窗，按 Ctrl+C 停止。
7. Google 會要求查看電子郵件地址及讀寫帳號可存取的所有試算表（依 Google 同意畫面可包含建立及刪除）。這個範圍比原站廣。應用程式只呼叫指定帳本與獨立設定表，不提供刪除檔案或任意範圍的 API。權杖若外洩，應用程式的動作白名單無法限制 Google API 直接存取。請勿將這個執行檔提供他人或任意共用。

## 驗收

- 確認畫面顯示「共用帳本 · 可編輯」。核對初始值，再新增一筆測試支出。更新或重新登入後確認只新增一次，帳戶餘額依原公式更新。含相同發票或接近的交易要有確認提示，按取消不得寫入。
- 在總覽近期交易或分析的交易查詢展開明細，試改金額。用另一視窗先修改同一筆，再回舊畫面送出，應提示資料已變更。試刪除、取消刪除、從當月回收筒還原。日期格原註解及 H:I 必須保留。
- 測試轉帳、繳卡費。每次一筆支出、一筆收入，分類均為轉帳，消費及預算不得增加。不可只刪一邊。
- 調整出勤，只能改單日，不新增任何獎金。嘗試修改涵蓋日期未記區間的日期應被拒絕。檢查預算、分類、目標及帳戶設定存入獨立檔。
- 用錯誤帳號、取消授權、重新連線及鎖定。若逾時或回讀異常，先核對帳本及操作紀錄，不自動重送。確認秘書長只操作正式帳本，不讓排程讀取測試表。

## 開發與復原

- 在專案根目錄執行 `node finance-script/execution/build.mjs --edit`。只部署 finance-executable/edit 內的兩個檔案。前端在建置時指定 `VITE_FINANCE_EDIT_DEPLOYMENT_ID`。未指定時沿用原來的唯讀或未連線模式。勿在前端填私人資訊。
- 本機自動化測試用 `VITE_FINANCE_EDIT_DEPLOYMENT_ID=isolatedReadOnlyFixture npx vite build --outDir /tmp/journal-preview/adam_os`，再用 `python3 -m http.server 3004 --bind 127.0.0.1 --directory /tmp/journal-preview`，另一終端執行 `JOURNAL_BROWSER=1 node finance.test.mjs`。Google 與帳本都以虛構資料替代。
- 每次查詢與更新都要驗證本人身分、部署模式及動作。由 Apps Script 取得鎖，依完整內容檢查舊版本。只追加明細 A:G 或出勤 A:B，修改前重讀，不改公式、帳戶、月統計或 H:I。含家庭欄的列禁止刪除。舊表的完全相同列、無法配對的舊轉帳和公式列不開放編輯。
- 新交易及首次更正的舊交易在日期格原附註後加入 AdamOS 識別資訊。成對交易共用一組 ID，兩列以單一 batchUpdate 異動。刪除只清除 A:G，保留列與識別資訊。回收筒依當月及刪除紀錄還原，若日期格被覆寫或識別資訊消失須人工核對。不要自行清除識別資訊。
- 操作紀錄為事前寫入的變更意圖，包含異動前後內容。它與原帳本跨檔，無原子交易保證，不能只看這張表判斷成功。以帳本回讀及請求識別核對是否生效。不要手動改動操作紀錄。與秘書長沒有共用鎖，最後重讀至送出間仍可能有同時更正或重複追加。請避開同時更正同一筆。疑似重複檢查不會自動合併或刪除紀錄。
- 如需停用，可封存獨立編輯部署並撤銷相關 Google 授權。停用不會復原已寫入的交易。保留原唯讀部署。同一專案內的版本共用指令碼屬性，退回步驟見下方。

## 重建 Windows 測試包

在根目錄執行以下指令。壓縮檔不含部署 ID、金鑰、帳本內容或身分資訊。啟動器只替換記憶體中的公開部署 ID，僅服務 127.0.0.1:3010 的前端靜態檔案，不接收金鑰或存取 Google API。

```sh
node finance-script/execution/build.mjs --edit
VITE_FINANCE_EDIT_DEPLOYMENT_ID=LOCAL_EDIT_DEPLOYMENT_PLACEHOLDER npx vite build --outDir finance-executable/preview
python3 finance-script/preview/package.py finance-executable/preview finance-executable/AdamOS-Finance-Edit-Test.zip
```

## 首次正式發布及退回唯讀

1. 沿用原本成功連線的獨立財務 Apps Script 專案，保留原唯讀部署。勿操作帳本綁定的指令碼或隔離測試專案。備份編輯器中的兩個檔案後，用 `node finance-script/execution/build.mjs --edit` 產生的 Finance.gs 和 appsscript.json 完整取代並儲存。
2. 在同一專案新增「API 執行檔」部署，存取權限僅限本人。Google 授權包括帳號可存取的所有試算表讀寫權限。保留 `FINANCE_ENVIRONMENT=LIVE_READONLY`、`FINANCE_ACTIONS=dashboard`、本人帳號和原帳本 ID。
3. Pages 工作流程只替換 `VITE_FINANCE_EDIT_DEPLOYMENT_ID`，保留不同的唯讀部署 ID。只在原儲存庫 main 注入公開部署 ID。可在本機 3004 測試流程用 `FINANCE_EDIT_EXPECTED_ID` 核對目標，請求由 Playwright 攔截。
4. 網站更新後先按「檢查 Google 連線」。取得 P0 且核對版本後，依上表設定 `FINANCE_SETTINGS_ACTIONS`，最後才把 `FINANCE_ENVIRONMENT` 改為 `LIVE_EDIT`。這會同步停用同一專案內舊唯讀部署的帳本查詢。請勿複製測試設定表 ID。
5. 按「連線」，確認「共用帳本 · 可編輯」、月份、既有明細與餘額。避免為了測試新增正式交易，第一筆實際交易送出後核對一次。

退回唯讀時，先將共用指令碼屬性 `FINANCE_ENVIRONMENT` 改回 `LIVE_READONLY`，再清空 Pages 的 `VITE_FINANCE_EDIT_DEPLOYMENT_ID` 並重建，確認「正式帳本 · 唯讀」。緊急停用時一併封存可編輯部署。切換不會撤銷已寫入的資料。

## 連線失敗時

在財務中心尚未解鎖時，按「檢查 Google 連線」，選擇本人帳號。這項檢查沿用正常登入的 Google OAuth 權限，Google 仍會要求試算表讀寫及電子郵件權限。前端只呼叫已設定的正式編輯版 financeRead，唯一參數是空物件字串 `{}`。目前版本驗證帳號後就會因缺少月份而拒絕，不會取得寫入鎖或讀寫試算表。檢查後清除記憶體內的權杖，不會解鎖。

| 結果 | 如何處理 |
| --- | --- |
| P0 | 帳號與編輯服務已回應。依前節確認已切換至 LIVE_EDIT 後再按「連線」。 |
| P1 | 核對 Google 帳號與編輯專案的 FINANCE_USER。 |
| G5、G7、G8 | 核對「部署 → 管理部署作業」中 API 執行檔的版本。應包含完整 Finance.gs 的 financeRead 函式及相符的 appsscript.json。只儲存程式不會更新固定版本的部署。 |
| G6、無查詢權限 | 核對編輯專案、Google Cloud 專案、試算表與電子郵件權限。不要開放匿名存取。 |
| G1、G2、G3、G4 | 分別代表服務暫時失效、請求額度、請求被拒或其他執行失敗。對照執行項目時間和版本，零秒且沒有記錄無法單獨判定原因。 |
| N1、N2、S0 | 分別代表無法收到 Google 回應、回應格式錯誤或後端回報未分類的例外。若只有一般登入出現 S0，核對 Sheets v4、帳本 ID 與權限。 |

排查只回報代碼或固定提示，不要貼出瀏覽器請求、指令碼屬性值、OAuth 權杖或財務金鑰。若儲存後重新讀取失敗，先核對帳本再決定是否需要操作。

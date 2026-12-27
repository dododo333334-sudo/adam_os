# Adam OS 財務中心 · Google 串接前驗收

**目前判定為暫緩直接上線。** 財務 API、日期與瀏覽器規則已用隔離替身驗收。Google 網頁應用程式、GitHub Pages 實站與 iPhone 尚未實測。本次不變更任何部署、帳本、觸發條件及秘書長流程。

## 目前路徑與阻礙

| 路徑 | 已確認行為 | 上線前門檻 |
| --- | --- | --- |
| GitHub Pages | Vite 基底為 `/adam_os/`，路由為 `#/finance`。Actions 建置目前只提供健身端點，未注入財務端點或裝置來源。現有網站會顯示尚未設定連線 | 日後另行核准才調整建置。單獨新增 GitHub 變數不會自動傳入 Vite。不可共用健身端點 |
| 瀏覽器 → Google | 財務客戶端只接受獨立的 HTTPS `script.google.com/macros/s/…/exec`。以 `text/plain;charset=UTF-8` POST JSON，帶 `credentials: include`、`no-store`、`no-referrer`，12 秒逾時 | 一般不需 OPTIONS 預檢，瀏覽器仍會檢查 CORS。GitHub Pages 無法替遠端伺服器授權。Cookie 的 SameSite、第三方 Cookie 限制及 iOS 隱私政策可能阻止 Google 工作階段送出 |
| Google 登入 | 後端採具名存取。每次請求和鎖內再次比對非空 active user、effective user 與 FINANCE_USER，另驗金鑰摘要與操作白名單 | 限本人、以存取者執行。登入 GitHub 或 Google 不保證跨站 fetch 取得 Google 身分。未授權、空信箱、身分不同一律拒絕。瀏覽器的跨站請求無法代替互動式 OAuth 同意 |
| ContentService → 回應 | JSON 可能經一次性網址轉到 `script.googleusercontent.com`。TextOutput 未提供自訂 CORS 標頭的介面 | 各跨來源階段須允許實際 Origin，帶憑證時還要 `Access-Control-Allow-Credentials: true`。萬用來源不能搭配憑證。跨來源轉址後 Origin 可能成為 `null`，不可為此信任所有 null 來源。登入頁 HTML、opaque、錯誤結構或月份不符都不得採用 |
| 金鑰與寫入 | 使用者只管理一把隨機財務金鑰。通過 Google 身分後仍逐次核對金鑰及操作。伺服器只存摘要。原帳本維持唯讀 | Google Cookie、API 金鑰、裝置解鎖三者用途不同。CORS 失敗時 POST 仍可能已執行。若回應不明，先在隔離表核對修訂與請求 ID，禁止自動重送或重建一筆。未確認讀取前不啟用寫入 |
| PWA 與裝置記憶 | 只預快取靜態檔。未核准來源不提供持久記憶。手動解鎖固定 30 分鐘 | 同帳號 Pages 的不同路徑共用來源。先檢查來源上的所有程式及 Service Worker，Safari 和主畫面模式分別驗收。裝置密文無法解決 Google 登入或 CORS |

### 安全替代方案，尚未實作

若任一必要瀏覽器無法通過具名讀取，建議保留 Pages 作入口，**將財務頁以頂層導覽開在獨立 Apps Script 網頁應用程式**。由 Google 完成登入及同意，透過 HtmlService 提供財務頁，使用非同步 `google.script.run` 呼叫同專案伺服器。這條路徑可避開 Pages 跨站讀取 ContentService 的限制，不需要付費代理。

- 另行核准後才新增 doGet、打包財務 UI 與通訊介面。只公開一個有長度與欄位限制的 RPC 入口，沿用 handle_ 的身分、單一金鑰、白名單、鎖與版本檢查。先將初始化、預覽與排程移出可呼叫範圍，採私有函式或獨立管理專案。沙盒工具不可一起發布。不要直接把整個現有腳本暴露給 HTML 用戶端。
- Pages 與新頁面不以網址、postMessage 或共用儲存傳遞金鑰及帳務。金鑰在財務頁內輸入。二次確認和記憶體鎖定維持不變。HtmlService 有 iframe 限制，必須重新驗證裝置解鎖可行性。若無法安全保留 WebAuthn，停用記住裝置並先確認這項體驗差異。
- 若必須留在 Pages 原頁面，可另評估 Google Identity Services 與 Apps Script API `scripts.run`。需要共同的標準 Google Cloud 專案、API 執行檔部署、授權來源和 OAuth scopes，前端會持有短效權杖，必須另行審查。此次沒有建立任何資源或切換登入方式。
- 不開放匿名，不改為以擁有者身分代跑，不使用 no-cors、JSONP、外部 CORS 代理、關閉瀏覽器安全功能或把 Google 權杖放進網址。

## 使用者操作清單

這些操作需要 Google 帳號及授權。第一部分不需要部署。第二部分必須等到另行同意建立測試部署。全程使用新專案、虛構資料與獨立測試金鑰。

### A. 只在編輯器建立隔離環境

1. 建議用沒有正式帳本權限的測試 Google 帳號。建立全新、非綁定、僅自己可編輯的 Apps Script 專案。不要使用原記帳、健身或秘書長專案。不要複製正式試算表。
2. 放入同版本的 `Code.gs`、`Portfolio.gs` 與 **僅供沙盒** 的 `sandbox/Sandbox.gs`。在專案設定顯示資訊清單，將 `sandbox/appsscript.json` 貼入根目錄 `appsscript.json`。不要上傳文件、Node 測試或整個倉庫。範本指定 V8、Asia/Taipei、僅限本人、以存取者執行，不會建立部署。明確要求 spreadsheets 與 userinfo.email。前者可存取該帳號獲授權的其他試算表，不能用試算表 ID 當作 Google 權限邊界。
3. 在密碼管理器生成一把隨機 64 位小寫十六進位測試金鑰。依 [SECURITY.md](SECURITY.md) 在可信任電腦本機算出摘要。手動填下表標為「先填」的三項。金鑰及摘要都不要貼到 GitHub、聊天、截圖或 Vite。
4. 在編輯器執行 `createFinanceSandbox`，核對權限後才允許 Google 授權。它只新建試算表，不接收已有 ID。初始四個分頁為明細、帳戶、出勤、月統計，Google 預設空白分頁保留。自動設定新文件 ID。若已存在 ID、啟用排程、不是指定本人或非指定唯讀清單，程式會拒絕。若途中失敗先查看雲端硬碟是否已產生未完成副本，請勿改用正式文件。
5. 以編輯器偵錯查看 `previewFinance` 回傳的欄位差異。月統計只人工核對。缺少原表或出現「停止」就先核對。只對此新建的隔離表依序執行 `initializeFinance`、`initializePlanning`、`initializePortfolio`。三者只建立缺少的財務專用分頁，遇同名異構不修補。再跑一次預覽，確認共 14 個業務分頁及原有空白頁。
6. 執行 `verifyFinanceSandbox`。它檢查時區、欄位與虛構資料，不透過網路測試網頁端點。沒有例外才通過。測試月 2032-02 應有出勤 1 天、單程票支出 74、測試錢包餘額 926。尚未設定預算、資產歷史等資料應保持缺漏。不要建立排程。
7. 完成編輯器驗收後，從待驗收的測試腳本版本移除 Sandbox.gs，只保留兩份核心程式和資訊清單。初始化函式不對 POST 開放。保留唯讀清單。此處可以停止，不必部署。

### Script Properties 完整對照

| 名稱 | 沙盒初始操作 | 用途及停用方式 |
| --- | --- | --- |
| FINANCE_USER | 先填 | 唯一允許的 Google 完整信箱，須和執行身分完全相符 |
| FINANCE_KEY_SHA256 | 先填 | 金鑰文字本身的 SHA-256 小寫十六進位摘要，無換行。刪除此屬性阻止後續 API 讀寫 |
| FINANCE_ACTIONS | 先填 `month,dashboard` | 精確限制查詢。刪除此屬性會恢復十項操作，不能用刪除來表示唯讀 |
| FINANCE_SHEET_ID | 不要先填 | 建立工具自動設定，只可指向新建隔離文件。不是完整 URL |
| FINANCE_SNAPSHOT_ENABLED | 不建立此屬性 | 只有 yes 允許擁有者月底函式，仍需另外執行或建立觸發條件。此次保持不存在 |

全部操作為 `month,dashboard,saveBudget,saveGoal,confirmFixed,saveAccount,saveCard,saveBill,saveLoan,savePayment`。未列出的操作一律拒絕。無第二把金鑰或舊版寫入開關。前端 VITE_FINANCE_ENDPOINT、VITE_FINANCE_DEVICE_ORIGIN 不屬於指令碼屬性，後者初驗保持未設定。

### B. 後續取得核准才做的 Google 網頁實測

1. 僅在隔離專案建立新的測試網頁應用程式版本，選擇「以存取網頁應用程式的使用者身分執行」及「只有我」。介面若無法提供所需組合就停止。複查版本、執行身分和存取對象。只用該部署的 /exec，不使用 /dev、轉址後網址或其他服務端點。
2. 以單一測試帳號完成 Google 授權。僅有 doPost，直接在網址列以 GET 開啟可能顯示缺少 doGet，不能當作 API 測試。若登入或同意頁透過 fetch 返回，停止該路徑，不將 HTML 當作成功。
3. 在乾淨的本機分支執行下列命令。將範例的 TEST_DEPLOYMENT_ID 換成已核准的測試部署識別。不要將金鑰寫入指令。不要使用 finance-mock 模式，避免把網路攔截當成實際 Google 回應。

```sh
npm ci
VITE_FINANCE_ENDPOINT=https://script.google.com/macros/s/TEST_DEPLOYMENT_ID/exec npm run build
npm exec -- vite preview --port 3010 --strictPort
```

4. 以乾淨瀏覽器開啟 `http://localhost:3010/adam_os/#/finance`。先用刻意錯誤且符合格式的測試值確認可以讀到 unauthorized。若只能看到網路錯誤，先排查 CORS 或登入，勿提交真正金鑰。只檢查開發者工具的狀態、來源網域、方法、回應類型及 CORS 標頭。不要複製請求本文、完整 Location、Cookie、HAR 或金鑰。轉址應以 GET 取得結果。遇到保留 POST 本文的 307/308 或非預期目的地主機請停止。
5. 使用指定測試帳號及沙盒金鑰登入，選 2032 年 2 月，核對 A6 數字。驗證錯誤金鑰、移除摘要、非指定帳號與登出皆無法取得資料。必要時用獨立瀏覽器設定檔避免多帳號干擾。還原測試摘要後重新連線。保持 FINANCE_ACTIONS 不變，嘗試儲存必須失敗且沒有新修訂。
6. 若具名查詢、拒絕情境及安全轉址均已通過，才可在沙盒暫改為 `month,dashboard,saveBudget`。只寫入一筆虛構的當月預算，確認追加一列、重新讀取一致、目標仍不可寫。若逾時或回應無法讀取，先核對試算表，不反覆點擊。結束後立即恢復 `month,dashboard`，停用測試部署並撤銷測試金鑰。
7. 只有日後另行核准的實際 Pages 來源才能完成最終驗收。localhost 通過不能推論 Pages 通過。分別核對桌面 Chromium、iPhone Safari 和加入主畫面的 PWA，包含登入、第三方 Cookie 預設政策、30 分鐘鎖定、手動中斷、無網路重整和撤銷。任一必要路徑失敗就暫緩正式串接。正式帳本、舊站與排程均不屬於這次操作。

## 本機重現與紀錄

在倉庫根目錄執行 `node finance.test.mjs` 及 `node finance.connection.test.mjs`。後者需 Playwright 與 Chromium，可用 CHROME 指定執行檔。另見 [README](README.md) 的前端與裝置測試。

| 本機隔離情境 | 結果 |
| --- | --- |
| 三個不同連接埠的本機來源，允許帶憑證的直連與 302 | 可讀。模型中 POST 轉 GET，第二站收到 Origin null。測試伺服器僅為模擬才回送來源，請勿仿作正式設定 |
| 缺 CORS 標頭、萬用來源、缺允許憑證、第一跳或第二跳拒絕 | 全部拒絕讀取。伺服器仍收到第一個 POST |
| 登入 HTML、HTTP 403、API unauthorized | 均未當成帳務資料 |
| Google 實際工作階段、Google 回應標頭、Pages 實站與 iPhone | 尚待帳號持有人驗收。測試未連線 Google，沒有重現真實跨站 Cookie 政策 |

紀錄只保留測試裝置、瀏覽器版本、日期、情境、成功與否和去識別化錯誤類別。不要附上帳號、網址參數、資料內容或授權資訊。

## 官方參考

[Web Apps](https://developers.google.com/apps-script/guides/web) · [Session](https://developers.google.com/apps-script/reference/base/session) · [Content Service 轉址](https://developers.google.com/apps-script/guides/content) · [TextOutput](https://developers.google.com/apps-script/reference/content/text-output) · [HtmlService 通訊](https://developers.google.com/apps-script/guides/html/communication) · [Apps Script API](https://developers.google.com/apps-script/api/how-tos/execute) · [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)

本次執行環境無法即時讀取上述官方頁面。上線前需按最新 Google 控制台與實測結果核對。

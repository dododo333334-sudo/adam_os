# 財務中心 v1 · 隔離驗收

這是獨立 V8 Apps Script 專案的原始碼。此階段只在本機使用虛構資料。沒有部署、觸發條件、試算表綁定或正式端點。原記帳、健身與既有自動化維持原狀。

## 本機重現

Node 24，先在儲存庫根目錄執行 npm ci、npm run check、npm run lint、npm run build。執行 `node finance.test.mjs` 會以 VM、試算表替身及程序內隨機金鑰驗證 Code.gs 與 TypeScript 客戶端。下列步驟只在本機測試假端點。請勿設定真實金鑰。

1. 終端機 A 執行 `npm exec -- vite preview --port 3000`。開啟 http://localhost:3000/adam_os/#/finance 應顯示「尚未設定連線」。
2. 終端機 B 在 Linux/macOS 執行以下指令，建置獨立的臨時副本。不要把這個副本發布。
   ```sh
   mock=$(mktemp -d)
   VITE_FINANCE_ENDPOINT=https://script.google.com/macros/s/financeMock/exec npx vite build --outDir "$mock/adam_os"
   python3 -m http.server 3002 --bind 127.0.0.1 --directory "$mock"
   ```
3. 終端機 C 執行 `FINANCE_BROWSER=1 node finance.test.mjs`。Playwright 攔截 POST 交給同一個 VM。測試端模擬允許跨來源憑證，不代表 Google 會允許。截圖在 shots/，不進 Git。
4. 依根目錄 README 執行 npm test 及兩種健身回歸，最後 git diff --check。

## 資料字典

原表只檢查契約，不調整名稱、順序、公式或權限。只有出勤及預算參與月份 API。previewFinance 在編輯器中回傳欄位差異，僅限擁有者檢視，不記錄到日誌。

| 分頁 | 欄位順序或區塊 | 處理 |
| --- | --- | --- |
| 明細 | 日期、帳戶、收支、分類、項目、金額、備註、家庭、誰付的 | 只核對表頭。保留實際收支，歧義備註待確認 |
| 帳戶 | 帳戶、收入、支出、淨額、起始餘額（日期可變）、目前餘額、備註 | 起始欄依名稱前綴比對 |
| 出勤 | 日期、出勤 | 日期須為 Sheets Date，按 Asia/Taipei 轉日。測試契約只認布林值，先確認實際標記 |
| 月統計 | 月份、分類統計、記帳前累計等區塊 | 人工核對。不可改月份選擇格或再次計入期初累計 |
| 預算設定 | 設定 ID、生效月份、適用範圍、分類、基本額、每出勤日加額、當月調整、修訂版、更新時間 | 追加版本，保留歷史。A 至 D 為純文字，金額為整數新台幣，更新時間由伺服器產生 |

每筆設定 ID 同時作重送識別，英文字母起始的 16–80 個英數、底線或連字號，請用字母前綴加 UUID。生效月份用 YYYY-MM。總預算的分類為空字串，分類規則指定分類名，以文字起首，限制 40 字，不接受公式。基本額與每日加額不可負，調整可正負，絕對值上限 10¹²。每個月份、範圍、分類由版本 1 依追加順序遞增，不得手動重排。修改沿用規則時須新增該月完整值，不回寫過往月份。舊月份若補登新版本，會影響後續尚未另設規則的月份。

同日有任何 true 算一天。整月只有 false 為零天。無列回傳 null，無法據此推論零天。按範圍挑選不晚於查詢月份的最新生效月與修訂版。額度＝基本額＋出勤日數 × 每日加額＋僅限同月的調整。總額獨立，分類額度不累加進總額，餘額與超支不結轉。未設分類限制仍扣總額，使用率為 null，顯示「未設定」。impact_ 為單筆預算影響純函式，expense 以扣款為正，override 可逐筆指定含零的影響，歧義時 pending，保留 actual。此階段不讀取真實交易。

## 介面與寫入邊界

僅 text/plain POST JSON，不接受額外欄位。禁止指定文件、工作表或範圍。每次核對 Google 使用者、操作及相應金鑰。回應由前端 Zod 驗證，逾時 12 秒。

- month 請求欄位為 action、key、month。回應為 version 1、timeZone Asia/Taipei、month、data。data 為 null 或 {days, limits}，limits 每項為 {category, amount, revision}，沿用先前月份時 revision 為 0。
- saveBudget 另外帶 rule，僅接受 id、scope（總預算或分類）、category、base、daily、adjustment、expected。expected 為該月該範圍的現有修訂版，首次為 0。成功回傳 version、month、id、revision。相同 ID、相同內容的重試回傳原版本，不再寫入。相同 ID 內容不同或舊版本回傳 conflict。網路中斷後以同一 ID 重試。ScriptLock 只涵蓋此獨立專案，其他程式與人工不得編輯新表。前端 saveBudget 僅供測試，頁面無寫入入口。
- 失敗僅回 error 代碼。unauthorized、missing、schema、marker、invalid、conflict、busy、unavailable。失敗或斷線清空畫面，切換月份取消舊請求。無快取、備份或裝置記憶。金鑰只透過請求本文傳送，勿記錄請求或截圖金鑰。

## 日後經核准的沙盒設定與實機驗收

1. 建立全新的獨立 Apps Script 專案，使用 V8 與 Asia/Taipei。只加入 Code.gs。選用無私人內容的隔離試算表，核對日期欄、出勤標記、表頭、公式與自動化依賴。不要貼入原專案或變更原部署。
2. 在專案設定的指令碼屬性填 FINANCE_SHEET_ID（沙盒 ID）、FINANCE_USER（允許的 Google 帳號完整信箱）、FINANCE_READ_KEY 與 FINANCE_WRITE_KEY（由密碼管理器各自產生 64 位小寫十六進位字串，不重用其他系統金鑰）。兩者缺一或相同，全部拒絕。FINANCE_WRITES 留空。僅沙盒驗收受限寫入期間設為 enabled，結束立即刪除。限制腳本編輯權限。
3. 僅在授權後的沙盒，透過編輯器偵錯執行 previewFinance 並查看回傳值。若有差異先停止。initializeFinance 只建立缺少的預算設定，不修補同名異構表，不建立其他分頁。完成後再次預覽。以上工具不接受網頁呼叫。
4. 未來獲准才另建網頁應用程式部署，採存取者身分執行並限制 Google 登入，禁止匿名。逐一驗證允許帳號、其他帳號、已登出、空身分、撤銷金鑰、越權與撤銷 Google 授權。Session.getActiveUser() 無法提供已核准信箱必須拒絕。測試只給必需的試算表與信箱存取權。
5. VITE_FINANCE_ENDPOINT 僅接受經核對的獨立公開 /exec 網址。不要填入任何金鑰或 ID 參數。先以測試帳號與臨時金鑰，由本機及日後核准的 Pages 來源在 Safari、Chromium 驗證帶憑證 POST、轉址及最終 JSON 可讀。確認回應允許指定來源及跨來源憑證、非萬用來源，確認登入頁 HTML、第三方 Cookie 阻擋或 CORS 失敗均不顯示數字。Google 可能無法同時支援此跨來源模式與使用者身分。若失敗，停止上線，先提登入流程差異供確認，禁止降級為匿名或 no-cors。
6. 再核對同月重送、並行衝突、缺欄與離線重整，確認舊表與舊自動化完全不變。通過前不得改用正式資料。無正式寫入計畫。

## 停用與輪替

立即停寫請刪 FINANCE_WRITES。撤銷任一金鑰即可阻止後續讀寫，或封存此獨立部署。輪替時以全新隨機值取代被撤銷的屬性，測試舊值被拒後才重新連線。撤銷無法遠端抹除已顯示的數字，各開啟頁面應手動中斷。移除前端端點可關閉入口的連線能力。不要刪除試算表或操作其他部署。

## 保留契約，未建立分頁

後續僅預留財務目標（目標 ID）、信用卡管理（卡片 ID）、貸款管理（貸款 ID）、資產歷史（快照 ID）、固定支出（規則 ID）、商品明細（拆分 ID、交易 ID）、對帳中心（對帳 ID、交易 ID）、執行紀錄（執行 ID）、財務分析（報告 ID）。日後以穩定交易 ID 關聯，列號與日期金額組合不可充當唯一鍵。若需變更舊表，先驗證原站及秘書長相容性。下一階段可使用 loadMonth、Snapshot、impact_ 與受限 saveBudget，尚未建立總覽、分析、預算編輯、帳戶、對帳或顧問頁。

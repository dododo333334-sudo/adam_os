# 財務中心 v1 / v2 · 隔離驗收

這是獨立 V8 Apps Script 專案的原始碼。此階段只在本機使用虛構資料。沒有部署、觸發條件、試算表綁定或正式端點。原記帳、健身與既有自動化維持原狀。

**一把財務金鑰供查詢與儲存。** 每次請求必須同時通過 Google 身分、金鑰與操作權限檢查。支援追加預算、目標、固定支出與[第三階段帳戶管理資料](PORTFOLIO.md)。見[安全性與裝置驗證](SECURITY.md)。

## 本機重現

Node 24，先在儲存庫根目錄執行 npm ci、npm run check、npm run lint、npm run build。執行 `node finance.test.mjs` 會以 VM、試算表替身及程序內隨機金鑰驗證 Code.gs 與 TypeScript 客戶端。下列步驟只在本機測試假端點。請勿設定真實金鑰。

1. 終端機 A 執行 `npm exec -- vite preview --port 3000`。開啟 http://localhost:3000/adam_os/#/finance 應顯示「尚未設定連線」。
2. 終端機 B 在 Linux/macOS 執行以下指令，建置獨立的臨時副本。不要把這個副本發布。
   ```sh
   mock=$(mktemp -d)
   VITE_FINANCE_DEVICE_ORIGIN=http://localhost:3002 VITE_FINANCE_ENDPOINT=https://script.google.com/macros/s/financeMock/exec npx vite build --mode finance-mock --outDir "$mock/adam_os"
   python3 -m http.server 3002 --bind 127.0.0.1 --directory "$mock"
   ```
3. 終端機 C 執行 `FINANCE_BROWSER=1 node finance.test.mjs`。Playwright 攔截 POST 交給同一個 VM。測試端模擬允許跨來源憑證，不代表 Google 會允許。截圖在 shots/，不進 Git。
4. 依 [SECURITY.md](SECURITY.md) 另啟動 3003 並執行裝置、安全性及一般建置測試。依根目錄 README 執行 npm test 及兩種健身回歸，最後 git diff --check。

## 資料字典

原表僅供讀取，不調整名稱、順序、公式或權限。出勤及預算參與 v1 月份 API，v2 分來源讀取。previewFinance 在編輯器中回傳欄位差異，僅限擁有者檢視，不記錄到日誌。

| 分頁 | 欄位順序或區塊 | 處理 |
| --- | --- | --- |
| 明細 | 日期、帳戶、收支、分類、項目、金額、備註、家庭、誰付的 | 按台北日期讀取。保留實際收支，歧義備註待確認 |
| 帳戶 | 帳戶、收入、支出、淨額、起始餘額（日期可變）、目前餘額、備註 | 起始欄依名稱前綴比對 |
| 出勤 | 日期、出勤 | 日期須為 Sheets Date，按 Asia/Taipei 轉日。測試契約只認布林值，先確認實際標記 |
| 月統計 | 月份、分類統計、記帳前累計等區塊 | 人工核對。不可改月份選擇格或再次計入期初累計 |
| 預算設定 | 設定 ID、生效月份、適用範圍、分類、基本額、每出勤日加額、當月調整、修訂版、更新時間 | 追加版本，保留歷史。A 至 D 為純文字，金額為整數新台幣，更新時間由伺服器產生 |

每筆設定 ID 同時作重送識別，英文字母起始的 16–80 個英數、底線或連字號，請用字母前綴加 UUID。生效月份用 YYYY-MM。總預算的分類為空字串，分類規則指定分類名，以文字起首，限制 40 字，不接受公式。基本額與每日加額不可負，調整可正負，絕對值上限 10¹²。每個月份、範圍、分類由版本 1 依追加順序遞增，不得手動重排。修改沿用規則時須新增該月完整值，不回寫過往月份。舊月份若補登新版本，會影響後續尚未另設規則的月份。

同日有任何 true 算一天。整月只有 false 為零天。無列回傳 null，無法據此推論零天。按範圍挑選不晚於查詢月份的最新生效月與修訂版。額度＝基本額＋出勤日數 × 每日加額＋僅限同月的調整。總額獨立，分類額度不累加進總額，餘額與超支不結轉。未設分類限制仍扣總額，使用率為 null，顯示「未設定」。impact_ 為單筆預算影響純函式，expense 以扣款為正，override 可逐筆指定含零的影響，歧義時 pending，保留 actual。此階段不讀取真實交易。

## 介面與寫入邊界

僅 text/plain POST JSON，不接受額外欄位。禁止指定文件、工作表或範圍。每次核對 Google 使用者、允許的操作及同一把財務金鑰。回應由前端 Zod 驗證，逾時 12 秒。

- month 請求欄位為 action、key、month。回應為 version 1、timeZone Asia/Taipei、month、data。data 為 null 或 {days, limits}，limits 每項為 {category, amount, revision}，沿用先前月份時 revision 為 0。
- saveBudget 另外帶 rule，僅接受 id、scope（總預算或分類）、category、base、daily、adjustment、expected。expected 為該月該範圍的現有修訂版，首次為 0。成功回傳 version、month、id、revision。相同 ID、相同內容的重試回傳原版本，不再寫入。相同 ID 內容不同或舊版本回傳 conflict。網路中斷後以同一 ID 重試。ScriptLock 只涵蓋此獨立專案，其他程式與人工不得編輯新表。
- 失敗僅回 error 代碼。unauthorized、missing、schema、marker、invalid、conflict、busy、unavailable。拒絕授權或斷線時清空畫面，切換月份取消舊請求。寫入內容或版本有誤時重新查詢。財務資料不進入快取或入口備份。金鑰只透過請求本文傳送，勿記錄請求或截圖金鑰。

## 日後經核准的沙盒設定與實機驗收

1. 建立全新的獨立 Apps Script 專案，使用 V8 與 Asia/Taipei。同時加入 Code.gs 與 Portfolio.gs。選用無私人內容的隔離試算表，核對日期欄、出勤標記、表頭、公式與自動化依賴。不要貼入原專案或變更原部署。
2. 在指令碼屬性填入 FINANCE_SHEET_ID（沙盒 ID）、FINANCE_USER（允許的 Google 帳號完整信箱）及 FINANCE_KEY_SHA256（依[金鑰設定](SECURITY.md)產生的摘要）。可另設 FINANCE_ACTIONS 縮小權限。限制專案編輯權。
3. 僅在授權後的沙盒，透過編輯器偵錯執行 previewFinance 並查看回傳值。若有差異先停止。確認後由指定擁有者執行 initializeFinance、initializePlanning 與 initializePortfolio，只建立缺少的財務專用分頁。重新核對表頭。這些指令不對外開放。
4. 未來獲准才另建網頁應用程式部署，採存取者身分執行並限制 Google 登入，禁止匿名。逐一驗證允許帳號、其他帳號、已登出、空身分、撤銷金鑰、越權與撤銷 Google 授權。Session.getActiveUser() 無法提供已核准信箱必須拒絕。測試只給必需的試算表與信箱存取權。
5. VITE_FINANCE_ENDPOINT 僅接受經核對的獨立公開 /exec 網址。不要填入任何金鑰或 ID 參數。先以測試帳號與臨時金鑰，由本機及日後核准的 Pages 來源在 Safari、Chromium 驗證帶憑證 POST、轉址及最終 JSON 可讀。確認回應允許指定來源及跨來源憑證、非萬用來源，確認登入頁 HTML、第三方 Cookie 阻擋或 CORS 失敗均不顯示數字。Google 可能無法同時支援此跨來源模式與使用者身分。若失敗，停止上線，先提登入流程差異供確認，禁止降級為匿名或 no-cors。
6. 核對缺欄、離線重整、單一金鑰讀寫、重送、衝突與授權撤銷。確認舊表與舊自動化完全不變。通過前不得改用正式資料。

## 停用與輪替

只要查詢時，設定 FINANCE_ACTIONS 為 `month,dashboard`。移除此屬性會恢復全部十項 API 權限。緊急停用請移除 FINANCE_KEY_SHA256，或封存此獨立部署。輪替時以全新隨機金鑰的摘要取代舊值，確認舊值被拒後，在各瀏覽器清除裝置授權並重新連線。撤銷無法遠端抹除已顯示的數字，各開啟頁面應手動中斷。不要刪除試算表或操作其他部署。

## 第二階段資料介面

只在核准的隔離副本核對下列契約。原記帳、出勤、帳戶、月統計與資產歷史全部唯讀，既有部署及排程不變。

- dashboard 請求欄位同 month。回應 version 2、timeZone、month、months（查詢月起倒序 12 個月，含出勤日、設定原值、當月調整、額度及該月版本）、transactions（含去年同期共 13 個月）、assets、accounts、goals、fixed、issues。來源失敗單獨標示，不以零替代，不回傳備註、家庭或代付欄。空交易月份無法證明有完整帳務，保留資料不足。
- 資產歷史採每月一列摘要。欄名依序為「月份、現金與存款、投資總額、信用卡未繳、貸款本金、可動用資金」。月份為 YYYY-MM 純文字，其餘為非負整數。淨資產採現金與存款加投資總額，再扣兩項負債。可動用資金須由來源提供，避免將受限資金列入。缺少必要組成就保留缺口，不自行回推。第三階段另提供受限的月底快照函式。
- 明細日期用 Sheets Date，依時間倒序顯示，保留同額同日各筆。金額為非負整數，收支方向用收入或支出。收支、分類或項目明確標為轉帳、轉入、轉出、信用卡繳款、繳卡費、卡費繳款、貸款本金、償還本金、還貸本金時，記為內部移轉，收支及預算排除。貸款利息須另列支出。未核對實際用字與混合本息格式前不可上線。
- 空備註按一般收支處理。沙盒約定「不列入預算」或「預算影響：有號整數」可逐筆覆寫影響，正數消耗預算、負數抵扣。第三階段相容的其他指示見[備註規則](PORTFOLIO.md)，無法辨識則待確認。實際收支仍保留，受影響的已用及預測暫不顯示。沒有寫回明細或修改備註。
- saveGoal、confirmFixed 使用相同財務金鑰，分別檢查操作權限。請求沿用 saveBudget 外形，rule 為 {id,request,expected,data}，id 是資料 ID，request 為本次請求 ID，皆使用字母前綴加 UUID。回應 version 2、month、id、revision。兩張表使用「請求 ID、資料 ID、修訂版、內容 JSON、更新時間」。伺服器鎖定後核對版本，只追加，不覆寫。相同請求重送須使用原識別與內容。遇到逾時請先重新查詢，確認是否已寫入。
- 目標內容為 name、target、date（YYYY-MM-DD 或空白）、account、saved、paid、archived。進度按目前已存加累計已付款，或唯一連動帳戶的非負目前餘額加已付款。帳戶連動時 saved 必須為 0。已付部分請從手動已存中扣除，勿重複填入。已封存目標不再配置帳戶。帳戶和目標都顯示目前狀態，不隨月份回溯。固定支出只在確認後儲存 category、item、amount，沒有自動扣款或記帳。

## 分析口徑與限制

結餘為收入減支出，儲蓄率為結餘除收入，零收入時不顯示比率。同期取台北本月截至當日或歷史月末相同日序，較短月份取可用日期。半年平均另列前六整月及其同期平均，缺月不補零。每日可用為未超支餘額除含今日剩餘日數後無條件捨去。月底預估依預算已用除已過日數再乘當月天數，無預測模型。

固定支出候選以近七個月分類與項目相同、至少連續三月、每月一筆且扣款日落差不超過七日判斷。當期最近一次價格較確認基準或前次月份高逾 20%、分類較前六個月同期均值高逾 50%、同日同帳戶同分類項目同額皆提示核對。只作提醒，不合併交易。這些門檻是本版判斷規則，可在 metrics.ts 調整。

本階段沒有家庭帳、投資明細、對帳或顧問頁。後續預留商品明細、對帳中心、執行紀錄與財務分析。日後須以穩定交易 ID 關聯，列號與日期金額組合不可充當唯一鍵。若需變更舊表，先驗證原站及秘書長相容性。

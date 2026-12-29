# 資料契約
入口設定沒有遠端端點。JSON 備份包含 version 1、theme（系統、淺色、深色）、groups、tools、favorites。完整型別見 src/model.ts。匯入需通過 schema、ID 唯一性及參照檢查，再經使用者確認覆蓋。空網址代表尚未設定。HTTPS 限制無法判斷目的網站是否可信。
## 摘要
在 src/api.tsx providers 加入 summary({id,load,render})。id 對應 SummaryData 的九種鍵，load 接受 AbortSignal，回傳對應型別的 Promise。請檢查 HTTP 狀態、驗證回應、設定逾時，沒有資料時隱藏。移除註冊即停用。禁止將摘要存入備份。
## 雲端
Cloud 預留 session、load、save。未登入回傳 null。未來優先透過 Google Apps Script 存取私人 Google Sheets。上線前需驗證跨來源請求與 Google 身分授權，伺服器逐次檢查使用者與權限。不可公開試算表或開放匿名寫入。同步前增加修訂版與衝突處理。不要把憑證放在 VITE_ 變數或 LocalStorage。

## 健身中心
src/fitnessData.ts 以 text/plain POST 傳送 action=fitness、key、from、to 和 sections。範圍為台北今日往前 89 天至本週日。僅讀 menu、records、steps、body、health、reviews、settings、exercises。只在記憶體保存本次查詢結果，與首頁摘要及 JSON 備份分開。partial 依 unavailable 區分缺表和空資料，驗證失敗時清除現有畫面。訓練以 ID 去重，排除熱身和空槓，單邊重量計兩側，磅換算公斤。未串接歷史有氧。

### 歷史訓練
初次查詢使用近 90 天至本週日的範圍。使用者可逐次向前查詢 365 天，只請求 records，截止日是已載入起日的前一天。依 ID 去重，保留原始重量及單位，容量以 kg 統一呈現。每日任一組缺重量或單位時當日總量留空。課表與實績分開計數。別名取自動作資料庫的「舊名稱（以｜分隔）」，無資料時以內建對照補足。未分類動作保留明細，不推測肌群。

### 進度計算

不增加 API 請求或儲存欄位。統計以台北日期計算，每週從週一開始。至少一筆正式組計為出勤一天。排課出勤率僅採截至今日且在查詢區間內的排課日，依日期去重，不代表已完成全部動作。補載的歷史紀錄沒有課表，不計算整段出勤率。期間沒有正式組或任一組重量、單位無效時，總容量留空。

每個動作依訓練日計算單組最高重量、最多次數及最高估算 1RM，三者可來自不同組。重量以雙側合計公斤比較。估算 1RM 限正重量，1 次直接使用該重量，2 至 10 次用重量 ×（1 ＋ 次數 ÷ 30）。較前次的變化以相同動作上一個訓練日為基準，任一日無值或基準為零時不顯示百分比。

身體指標各自依日期去重，保留同日最後一筆有效值。以今日往回 0～6 天對照 7～13 天，移動平均則以所選量測日往前取含當日 7 天範圍內已載入的量測。缺值不補零，缺一段不顯示差值。體脂率差以百分點表示。

### 教練分析

沿用 fitness v1 的 reviews、records、health、steps，沒有新增外部請求或寫入。週報依週起始日由新到舊排列，跳過未來及沒有任何分析內容的列，同週多份報告保留各筆並優先顯示最後一筆。布林值以「是」「否」呈現。訓練統計採起始日到第 7 天，尚未結束的週只算到台北今日。若沒有 records，省略統計。

睡眠、靜止心率、HRV、深層睡眠、REM 睡眠、活動熱量、運動、血氧、VO₂ Max 和呼吸速率取自 health，步數另取自 steps。各指標只保留每日最後一個有效值。活動熱量、運動、步數及兩項睡眠分期可為零，其他指標須為正值。分鐘數上限為 1440，百分比上限為 100。比較基準使用選取量測日前第 1～14 天中已載入且有值的日期，顯示實際天數，不補零。若無可比較紀錄，省略差值。血氧差使用百分點。每次更新或中斷連線後重設週報和健康指標選擇。

### 正式部署驗證

Pages 僅在建置步驟接收 VITE_FITNESS_ENDPOINT 公開網址。前端只向該部署發送 POST，不採用工具清單內的自訂網址。成功和部分成功回應的 version 必須是 1，timeZone 必須是 Asia/Taipei，today、from、to 必須與本次查詢完全相符，否則拒絕更新。收到 unauthorized 時清除已載入資料及本次金鑰，沒有後備的匿名讀取路徑。


### 健身中心的裝置記憶

只有勾選「記住此裝置」且 fitness 回應驗證通過後，才會以 Web Crypto 產生不可匯出的 AES-GCM 金鑰，使用隨機 12 位元組 IV 加密唯讀金鑰。IndexedDB 的 adam-os.fitness 資料庫將密文、IV 及 CryptoKey 存在 credentials 內，索引和附加驗證資料均使用該次建置的公開端點，避免不同部署沿用。持久化金鑰與密文在相同來源內，同來源程式仍可呼叫解密。無法使用加密或儲存時顯示提示，絕不降級保存明文。入口設定與備份格式不變。

只在進入健身中心時讀取並自動同步，切換健身分頁不重送。網路錯誤可重試。收到 unauthorized 或手動清除時移除該端點的已存金鑰及畫面資料，透過 BroadcastChannel 通知同一瀏覽器的其他健身分頁中斷連線，通知不含任何密鑰或個人資料。瀏覽器不支援 BroadcastChannel 時其他已開啟分頁須自行關閉。

## 財務中心

使用 Google Identity Services OAuth 2.0 Token Model。瀏覽器送出 `POST https://script.googleapis.com/v1/scripts/{deploymentId}:run`，使用 API 執行檔部署 ID，請求標頭為 Authorization Bearer 及 application/json。僅使用記憶體中的權杖，省略 Cookie、禁止轉址、禁止 HTTP 快取。每次重新確認 Google 身分及操作權限。

外層請求物件的 `function` 固定為 `financeRead`，`devMode` 固定為 false。`parameters` 只含一個 JSON 字串，查詢時內層只接受 `action`、`month`，分別為查詢名稱及 YYYY-MM。寫入另帶 rule。拒絕舊版 key 欄位。文件、範圍與身分不由前端決定。不得記錄 Authorization、請求本文或回應。

成功時要求 `done === true`，解析 `response.result` 的 JSON 字串，檢查來源與建置環境一致（隔離版 `adam-sheets-v2`，正式唯讀版 `adam-ledger-readonly-v2`）及 data 的版本、月份與結構。month 為 v1 出勤預算，dashboard 為 v2 總覽、交易、預算原值與 portfolio。固定展示回應不接受。服務錯誤只回傳 source 及 error 代碼。HTTP 401、403 與操作層錯誤另行處理。唯讀建置與唯讀執行檔均不允許寫入。

正式唯讀版僅允許 dashboard。資料來自明細、帳戶及出勤，未設定的來源維持 null，日曆日與區間處理見[正式帳本唯讀設定](finance-script/LIVE.md)。

詳見[驗收步驟](finance-script/GOOGLE-ACCEPTANCE.md)、[回應與歷史契約](finance-script/README.md)、[裝置及權限](finance-script/SECURITY.md)。

### 可編輯版（獨立部署）

[設定與驗收說明](finance-script/EDIT.md)使用獨立編輯部署。保留 scripts.run 與 financeRead，回傳來源必須為 `adam-journal-v2`。登入額外需要使用者確認 Sheets 讀寫範圍。未設定編輯部署 ID 時需配合新版唯讀部署。

dashboard 一次讀取所選月與前 11 個月。為保留各月完整比較基準，回應包含 23 個月預算與出勤彙總、24 個月交易範圍、12 個月的 journal.days、journal.deleted，以及可辨識明細的 editor。新增時用戶端產生全新 id、request，expected 留空，既有資料須回傳之前讀到的 id 和 expected。每次變更均須帶 action、month、rule，rule 包含 id、request、expected、data、confirmed。成功收據為 version 3、month、id。伺服器保留操作前後內容，不記錄權杖。

| 動作 | data | 寫入範圍 |
| --- | --- | --- |
| saveEntry | day、kind、account、to、category、item、amount、note | 明細 A:G。依日期、帳戶、收支、金額、項目及發票識別提示疑似重複。轉帳和信用卡繳款同批寫出兩筆 |
| deleteEntry | null | 二次確認後清除對應交易的 A:G。保留日期格識別資訊，不刪列 |
| restoreEntry | null | 二次確認後從操作紀錄還原未遭覆寫的空列 |
| saveDay | day、worked | 出勤 A:B。拒絕重複日期與跨區間覆寫，不產生外勤獎金 |

conflict 表示舊內容已變更。duplicate 須先由本人核對再送出確認。uncertain 表示無法確認是否完成，不得自動重試。protected 表示涉及公式、家庭欄位、無法配對的轉帳等保護條件。八個版本化設定動作沿用前述資料契約。兩端沒有共用交易鎖，先重新讀取及二次檢查仍無法排除同時寫入。

### 對帳與發票的模擬契約

現有 dashboard v2 可省略下列欄位，無需改動 Apps Script 部署。現階段僅瀏覽器測試提供 inbox。原帳本不增加欄位，郵件、電子發票與比對仍由秘書長負責。

| 欄位 | 用途 |
| --- | --- |
| transactions[].id | 來源提供的穩定交易 ID。缺少時不推測關聯 |
| inbox.payments[] | id 是唯一付款 ID，transactionId 是關聯交易 ID 或 null。另含 day、vendor、account、amount、discount、confirmed、lines |
| lines[] | name 品名、qty 正整數數量、price 單價、category 分類、item 項目。以整數新台幣計價，缺分類時交由人工核對 |
| inbox.runs[] | source 來源、at 帶時區時間戳、state 成功／逾時／中斷／失敗。各來源取最新狀態提醒。逾時由來源判定，本機不假設排程頻率 |

同一付款 ID 不可重複。交易 ID 須一對一，支出類型、日期、帳戶與金額皆須相符。來源已確認且商品完整時直接歸類。折扣按商品原價占比分配，剩餘元數按餘數由大到小分配，同餘數依原順序。依分類及項目彙總，合計須等於付款額。帳戶與對帳保留一筆付款，分析以彙總列取代母交易。排除預算的交易維持排除，特殊預算金額未能確定如何分配時標示待確認。模擬補登的預算影響亦待確認。

正式接入前須先協調秘書長提供穩定 ID、執行狀態及重送防重契約，另驗證秘書長的追加及查重規則。對帳功能暫不新增遠端寫入動作或觸發條件。

### 顧問計算規則

以台北當日或過去月份最後一日為截止日，週報對照前七天，月報對照上月同期。無比較資料時不推算差額。優先提醒超出總預算，其次找出支出增加最多的分類並提供明細。固定支出、銀行存款和目標取目前狀態，負債及資產變化使用相應月底快照。未串接時保留缺值。

分數僅供試算，暫以四項等權重。各項比例限制於 0 至 1，乘以 25 後四捨五入，再相加。四項分別為儲蓄率除以 20%、2 減預算使用率、淨資產占資產比例、未封存目標的平均達成率。缺少任一必要依據時不給總分。尚未核定正式權重、報告排程或歷史報告來源，不自動變更預算。

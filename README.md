# Adam OS
個人網站入口。使用 Node.js 24 與 npm。

- npm ci 安裝鎖定版本，npm run dev 啟動開發環境。
- npm run check、npm run lint、npm run build 執行驗收與打包。
- 在一個終端機執行 npm exec -- vite preview --port 3000，另一個執行 npm test。Playwright 預設開啟 /usr/bin/chromium，可用 CHROME 指定其他 Chromium。截圖存入 shots。
- python3 preview.py 可在上一層產生單檔展示版，不含 Service Worker。請用正式 HTTPS 網站長期保存資料。

## 開始使用
點未設定工具填入 HTTPS 網址，已設定的工具從「全部工具」右側鉛筆修改。首頁常用工具可左右滑動，點編輯後以星號收藏，拖動左側把手排序。「設定 → 管理工具」包含隱藏項目。分類內排序與收藏順序獨立，跨分類請改工具的分類欄位。

設定只存在本機瀏覽器。清除網站資料、換裝置、改網域或改用主畫面版時可能需要先匯出再匯入。備份為明文，勿包含任何敏感資訊。

## GitHub Pages 部署
1. 在 [Settings → Pages](https://github.com/dododo333334-sudo/adam_os/settings/pages) 的 Build and deployment 將 Source 設為 **GitHub Actions**。確認儲存庫允許執行 GitHub 官方 Actions。
2. 推送到 main，或在 [Actions → Deploy Adam OS](https://github.com/dododo333334-sudo/adam_os/actions/workflows/pages.yml) 選 Run workflow，選 main 執行。首次啟用前若曾失敗，請重新執行。
3. 工作流程以 Node.js 24 執行 npm ci、Lint、TypeScript 和 Vite 建置，僅發布 dist。等 build、deploy 都變綠後開啟 [Adam OS](https://dododo333334-sudo.github.io/adam_os/)。
4. 在全部工具、搜尋和設定頁重新整理，確認仍停在原頁。iPhone Safari 用分享選單「加入主畫面」。先連網載入完整頁面再測試離線。

本機開發與預覽也使用 /adam_os/，例如 http://localhost:3000/adam_os/ 。若更名，請同步調整 vite.config.ts 的 base、test.mjs 與 preview.py。分頁使用 #/tools、#/search、#/settings，不需要伺服器轉址。若看到 404，請先確認 Pages 來源、最近一次執行結果和網址大小寫。

GitHub Pages 為公開靜態網站。同一帳號 github.io 底下的專案共用瀏覽器來源，請勿保存機密。未來後端優先採用 Google Apps Script，資料優先存放於非公開的 Google Sheets，入口設定使用 LocalStorage。健身中心可選擇在此瀏覽器記住唯讀金鑰，限制見下方。

# 維護指引
先讀 README、DESIGN、ARCHITECTURE、API。介面用台灣繁體中文，維持 iPhone 優先。禁止填入猜測網址、示範摘要、金鑰或個人備份。
異動儲存格式前新增遷移與舊版匯入測試。圖示與色盤只在尾端追加，既有索引不可重排。
每次修改執行 README 的檢查與 Chromium 測試，檢閱四種尺寸及深淺色截圖。不要提交 dist、shots、.env 或本機資料。

## 健身中心

首頁、分類及搜尋的預設健身紀錄（t1）會開啟 #/fitness。從「開始訓練」前往原有網址，未填時開啟訓練誌今日頁。「訓練分析」內可直接查看互動肌群圖與容量，原網站的分析頁仍保留。四個分頁都能直接重新整理。預設只連線一次，離開健身中心或重新整理後需要重新輸入金鑰。

在個人裝置勾選「記住此裝置」並成功連線後，用同一瀏覽器再次進入健身中心就會自動更新。需要移除時，在任一健身分頁底部按「中斷連線並清除此裝置的金鑰」。此操作只清除這個瀏覽器的連線，不會變更 Google 的金鑰。清除網站資料、更換瀏覽器、使用無痕模式或從主畫面開啟時，可能需要重新設定。

只有在信任此瀏覽器使用者及同一 GitHub Pages 來源的所有專案時才勾選。這些專案可共用同一份網站儲存空間，本機加密無法阻止同來源程式執行解密。若裝置遺失，請在 Apps Script 更換唯讀金鑰。

正式站在 GitHub Pages 建置時指定已核對的 workout-map 網頁應用程式公開網址。本機預設不連線。GitHub Pages 發布不會更新 Apps Script。

1. 在健身試算表繫結的 Apps Script 專案核對 workout-map 的 fitness v1 版本、存取權限與指令碼屬性 ADAM_FITNESS_READ_KEY。使用密碼管理器建立 64 位隨機十六進位字元，金鑰原文只放在指令碼屬性和本人使用的密碼管理器。保留原有部署網址，確認新版在原訓練網站與捷徑仍可使用。
2. 若更新原部署，保留同一個 /exec 網址。若更換部署，先在 Apps Script「管理部署作業」核對專案與公開網址，經審查再更新 .github/workflows/pages.yml 內的 VITE_FITNESS_ENDPOINT。網址會公開，禁止填入金鑰、私人試算表網址或其他憑證。
3. 合併至 main 或在 main 手動執行 Deploy Adam OS。只有原儲存庫使用這個正式網址，分支複製的儲存庫預設不啟用。
4. 進入健身中心，使用臨時測試金鑰確認跨來源連線、錯誤金鑰、資料範圍、各分頁與空資料。撤銷測試金鑰後按更新，應清除已載入資料。改用本人的新金鑰驗收。僅在網站連線對話框輸入，勿放入建置變數、網址、備份或儲存庫。
5. 要立即停用新查詢，移除伺服器端指令碼屬性。清除已開啟頁面的資料請按中斷連線。若要隱藏連線入口，另移除工作流程中的 VITE_FITNESS_ENDPOINT 後重新發布。原訓練網站使用獨立的舊介面。

執行 npm test 後，在相同的 3000 預覽伺服器執行 node fitness.test.mjs。測試連線流程時，另執行 VITE_FITNESS_ENDPOINT=https://script.google.com/macros/s/mock/exec npm run dev -- --port 3001，再以 FITNESS_TEST_URL=http://localhost:3001/adam_os/ node fitness.test.mjs 測試。Playwright 攔截模擬請求，無需真實金鑰。

### 使用訓練分析

開啟 #/fitness/training。未連線仍能查動作圖鑑。選動作看主要及次要肌群，或點人體部位篩選動作。正面與背面按鈕可單獨放大，再按一次回到雙面。小區域可用下方肌群選單。圖上紅色表示主要、淺珊瑚紅表示次要，與強度或疲勞程度無關。

連線後可依實際排課日期看課表分布，或按今天、本週、近 7、30、90 天篩選正式訓練。選擇動作查看已載入期間的單日容量、逐組明細與前次比較。日期選單和圖上節點可切換紀錄。載入前一年只補重訓，重新整理或更新會回到預設期間。

如要換圖，底圖在 public/muscles.webp，點選區域在 src/muscles/regions.ts，色票在 analysis.css。更換姿勢或尺寸時須一併校準座標。肌群圖僅供運動示意。動作名稱及肌群對照由 catalog.ts 維護，連線時優先使用動作資料庫。

### 訓練統計、肌力進步與減脂成效

「訓練分析」上方可切換本週、本月、近 90 天，載入歷史後可查看整段已載入期間。展開出勤日曆可逐月核對最近 90 天。下方肌肉圖的期間篩選獨立運作。選擇動作後，可比較各訓練日的容量、最高重量、單組最多次數和估算 1RM。新高只和已載入的較早紀錄比較。

「身體變化」可切換身體指標，查看最近兩段 7 天的平均差及量測天數。折線圖可切換單日值及移動平均，日期選單可用鍵盤操作。圖表用原始量測值計算，身體組成清單保留來源提供的七日平均體重。兩者量測區間不同時數字可能不同。

### 教練週報與恢復數據

從總覽的教練建議或「教練分析」進入 #/fitness/coach。週報預設顯示最近一期，可依起始日切換，查看該週正式組、課表調整原因與是否需要減量。展開個別主題查看上次調整成效、肌力、肌群訓練量、停滯動作、減脂保肌和恢復狀況。建議來自試算表已填寫的週報，網站不會產生新建議或更改課表。

「恢復與活動」獨立顯示近 90 天已匯入試算表的健康紀錄。點選睡眠、靜止心率或 HRV 卡片，或用選單切換其他指標。選取量測日可比較當日數值與之前 14 天的平均。各指標最近一次量測日期可能不同。網站不直接存取 iPhone 或 Apple 健康。

## 財務中心 · 第四階段唯讀驗收

原網站「財務管理 → 財務中心」沿用 `#/finance`、`#/finance/analysis`、`#/finance/budget`、`#/finance/accounts`。「個人記帳」保留原連結，新增「對帳」`#/finance/reconcile` 與「顧問」`#/finance/advisor`。

請依 [Google 隔離實機驗收指南](finance-script/GOOGLE-ACCEPTANCE.md) 產生唯一入口的 API 執行檔。GitHub Pages 僅在原儲存庫 main 發布，依工作流程的正式部署 ID 決定帳本存取模式。一般本機建置未設定時不會要求 Google 授權或顯示範例資料。Google Identity Services Token Model 取得短效權杖後，使用同一把財務金鑰呼叫 scripts.run。正式帳本須另依[正式唯讀設定](finance-script/LIVE.md)建置，隔離版只讀取虛構試算表。[可編輯版](finance-script/EDIT.md)須另設獨立 API 執行檔。同一專案共用指令碼屬性，退回唯讀時須恢復 LIVE_READONLY 並清空編輯版部署 ID 後重建。記帳本的既有寫入端是秘書長。

- 總覽先看淨資產、可動用資金與預算餘額。展開「近 12 個月趨勢」才會切換圖表月份，收起時回到查詢月。由待處理事項可進入信用卡、核對付款或展開消費提醒。
- 「近期交易」的「全部」直接進入分析的「交易查詢」。按日期查看可展開月曆，更多篩選提供分類、收支和帳戶。消費概況仍可從圓環查看各項目。
- 預算保留出勤天數，展開「預算怎麼算」可核對基本額、出勤加額與調整。帳戶先顯示目前餘額，資產分布、卡片帳單明細與貸款本金趨勢按需展開。
- 點眼睛只遮住金額，圖形與百分比仍可見。借出裝置前請鎖定。固定 30 分鐘、Google 授權失效、重新整理或手動中斷皆須重新解鎖。切換工具與更新不延長時間。
- 核准來源及支援 WebAuthn PRF 的裝置可在成功連線後選擇「記住此裝置」。更換端點須重新註冊，Google 授權仍須有效。

詳見[裝置與金鑰](finance-script/SECURITY.md)、[資料契約與本機測試](finance-script/README.md)及[帳戶、信用卡與貸款](finance-script/PORTFOLIO.md)。本版未建立觸發條件。

### 對帳與顧問的隔離測試

- 對帳先顯示待處理的付款，展開才看商品、分攤與比對結果。執行紀錄預設收起。秘書長尚未接入，正常建置顯示未連線。只在本機模擬測試開放確認、修改及補登。換月、更新、鎖定或離開財務中心會清除模擬修改。
- 顧問先顯示近七天摘要。切換月度報告可查支出變化、預算、存款、負債、目標與分項試算。依查詢月份的帳本即時計算，不傳送至外部 AI。沒有歷史報告儲存或自動排程。
- [隔離測試方式](finance-script/README.md)沿用原有建置。瀏覽器測試提供虛構付款及執行紀錄，不會把範例放進網站。計算規則與串接前提見 [API.md](API.md)。

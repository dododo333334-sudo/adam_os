# 財務中心的 Google 登入與記憶體快取

## 身分與存取

- 僅限本人使用 Google Identity Services。API 執行檔固定版本、存取範圍 `MYSELF`，不啟用匿名網頁。讀寫都要核對 Session.getActiveUser() 與 Session.getEffectiveUser() 的非空信箱，兩者須等於伺服器屬性 FINANCE_USER。寫入前取得 ScriptLock，再次檢查身分、環境及允許動作。範圍、試算表 ID 和身分不能由瀏覽器指定。
- 取消第二把憑證後，Google 帳號安全更重要。建議啟用 Google 兩步驟驗證或通行金鑰。讀寫範圍為電子郵件及使用者能存取的所有試算表，超出單一帳本。若權杖外洩，Google API 不受本程式的動作清單限制。僅信任本人的瀏覽器及同來源下的網站。
- 權杖只存於記憶體，只放在 scripts.run 的 Authorization 標頭。禁止在網址、日誌、備份、HAR 或截圖中保留權杖或帳本回應。前端不把權杖或帳本資料寫入 IndexedDB、LocalStorage、SessionStorage、Cookie 或 Service Worker 快取。原正式站未啟用財務裝置保存。曾在隔離測試來源使用舊版裝置記憶時，可針對該來源移除舊的 adam-os.finance.v2 資料庫。新版不讀取舊憑證。
- 舊版的 FINANCE_KEY_SHA256 不再參與新版本的授權。升級後仍需檢查舊部署，確認不再需要回復舊版才移除舊屬性。禁止沿用舊版前端呼叫新版執行檔。切換說明見 [EDIT.md](EDIT.md)。

## 鎖定及同步

以 Google 回傳的 expires_in 為準。頁面可見且財務中心開啟時，正常的一小時授權在到期前五分鐘以 GIS prompt=none 嘗試續連一次。新權杖須經權限範圍與後端唯讀查詢驗證才能接手，續連不會重送修改。有效時間不足六分鐘的短效授權不自動續連。使用系統時鐘與單調時鐘檢查經過時間。手動鎖定、中斷或身分驗證失敗會透過 BroadcastChannel 要求同來源開啟中的分頁鎖定，不傳送帳本。鎖定、授權到期、離開文件或重新整理會清掉本頁的授權、資料與月份快取。鎖定不會登出 Google 帳號或撤銷 Google 已核發的權杖。

首次成功讀取後 LocalStorage 僅記下 adam-os.finance.resume.v1=yes 的偏好。重新開啟財務中心時嘗試重新取得 Google 授權，必須通過後端身分驗證才顯示資料。手動中斷或鎖定會移除此偏好。Google 可能要求互動，Safari 或 PWA 也可能擋下未經點擊的授權視窗。續連被擋時只保留舊授權至到期，屆時清除資料。重新開啟時若無法自動取得授權，可點「重新授權」。共用裝置請先手動鎖定再離開。

可編輯版首次請求將所選月份和前 11 個月的檢視存入本頁記憶體，跨區間時最多保留 24 個可選月份。每月只取自己的交易、去年同期比較範圍、出勤與回收筒。外部記帳不會推送，請按「更新」清除快取並重讀。儲存也會清空快取並重讀，不以快取取代後端版本、重送與衝突檢查。舊分頁可能仍有之前的畫面，請避免同時更正同一筆。

## 本機測試

依 [本機重現](README.md) 啟動 3002，再執行以下指令啟動 3003。另開終端機執行 `node finance.security.test.mjs` 和 `node finance.connection.test.mjs`。可編輯版 3004 的測試見 [EDIT.md](EDIT.md)。

```sh
dir=$(mktemp -d)
VITE_FINANCE_DEPLOYMENT_ID=isolatedReadOnlyFixture npx vite build --outDir "$dir/adam_os"
python3 -m http.server 3003 --bind 127.0.0.1 --directory "$dir"
```

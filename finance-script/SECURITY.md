# 財務中心授權與裝置解鎖

## 金鑰設定

使用密碼管理器產生一把獨立、均勻隨機的 64 位小寫十六進位財務金鑰，保存在密碼管理器中。不得使用自訂密碼或沿用原本的讀取金鑰。不要把金鑰填入 Vite、GitHub 變數、終端機指令、網址、表格或程式碼。

在可信任的本機終端機執行以下指令，依提示輸入金鑰，僅將輸出的 SHA-256 摘要填入獨立 Apps Script 的指令碼屬性 `FINANCE_KEY_SHA256`。計算對象為 64 字元本身，不含換行。摘要無法直接用來登入。移除舊版兩個金鑰屬性和舊寫入開關，本版不讀取它們。

```sh
python3 -c 'import getpass, hashlib, re, sys
key = getpass.getpass("財務金鑰 ")
if not re.fullmatch("[a-f0-9]{64}", key): sys.exit("格式不符")
print(hashlib.sha256(key.encode("utf-8")).hexdigest())'
```

## 每次請求的授權

- 網頁應用程式使用存取者身分，僅限 Google 登入。每次 POST 先檢查 Session.getActiveUser() 與 Session.getEffectiveUser() 的非空信箱均與 FINANCE_USER 完全相符、金鑰摘要吻合、操作在允許清單中。取得指令碼鎖後、存取試算表前再次檢查。請求不可自訂使用者、角色或寫入範圍。
- FINANCE_ACTIONS 未設定時，指定帳號可使用 `month,dashboard,saveBudget,saveGoal,confirmFixed,saveAccount,saveCard,saveBill,saveLoan,savePayment`。若要縮小權限，填入逗號分隔的子集。空字串不授權任何操作，未知操作無效。網頁首次連線與儲存後更新都需要 dashboard。要立即停用所有請求，移除 FINANCE_KEY_SHA256。第一次驗收依 [Google 驗收指南](GOOGLE-ACCEPTANCE.md) 明確設定查詢清單。
- 只追加預算、目標、固定支出、帳戶設定、卡片、帳單、貸款與還款紀錄版本。伺服器檢查重送識別及修訂版。封存目標與清除裝置授權需確認，登錄或修改還款也有確認提示，沒有永久刪除帳務的 API。確認視窗用來防止誤觸，後端獨立執行權限檢查。
- 解鎖後，分頁僅在記憶體持有金鑰，透過 HTTPS POST 本文提交。離開財務畫面清空資料，同一分頁在 30 分鐘內可切回查詢及儲存。讀寫不延長期限。到期、時鐘倒退、重新整理、pagehide、手動鎖定或授權失敗會清除工作階段。回到前景及操作時再次檢查。這是前端鎖定期限，金鑰本身的有效期由後端輪替控制。
- 手動鎖定、中斷、清除或授權失敗時透過 BroadcastChannel 通知同來源其他分頁鎖定，不傳送金鑰或資料。已送出的寫入可能已完成，連線中斷後請先查詢再操作。

月底排程限擁有者身分，另須明確設定 FINANCE_SNAPSHOT_ENABLED。它不接受網頁請求，也不需存放可登入的金鑰。要停用排程請移除該屬性和對應的觸發條件。[第三階段說明](PORTFOLIO.md)列出前置檢查。

## 裝置記憶的開放條件

GitHub Pages 同帳號下不同專案可能共享同一來源與 IndexedDB。WebAuthn 的 RP ID 是網域，不能限定 /adam_os/ 路徑。若同來源其他程式被入侵，它可能誘使使用者進行裝置驗證或在解鎖後取得資料。單純使用可被同來源程式呼叫的 CryptoKey，或先做一次生物辨識再讀取普通本機密文，均不足以隔離此風險。

開放前先確認 HTTPS 來源只託管受信任的專案，建議隔離來源。檢查同來源腳本、Service Worker、發布權限與相依套件。建置時將公開的 `VITE_FINANCE_DEVICE_ORIGIN` 設為核准的完整來源（協定、主機及非預設連接埠，不含路徑或結尾斜線）。前端要求完全符合 location.origin，RP ID 使用主機名稱。只有 localhost 可用 HTTP 測試。未設定或不符時只能手動連線。遷移來源或端點需重新輸入金鑰和註冊，不搬移舊密文。

## 記住此裝置

1. 只有當次財務連線成功才可選「記住此裝置」。建立平台通行密鑰，要求 WebAuthn userVerification=required 和 PRF。以隨機挑戰要求驗證，核對憑證識別、使用者在場與驗證旗標、PRF 輸出。系統可能要求兩次確認。
2. 以隨機鹽取得的 32 位元組 PRF 結果作為 AES-GCM 金鑰，再以本瀏覽器不可匯出的隨機 AES-GCM 金鑰加密外層。兩層各用新 IV，附加驗證資料綁定用途、來源與端點。IndexedDB 只保存密文、必要參數和不可匯出的外層 CryptoKey。應用程式不持久保存明文、PRF 結果、解鎖期限或金融資料。
3. 每次重新解鎖均須取得新的驗證結果且可解密，隨後必須通過 API 的身分與金鑰檢查。PRF 不可用、驗證取消、儲存失敗或密文不符時拒絕裝置解鎖。可自行輸入金鑰一次性連線。這是本機解密，不是伺服器端的 WebAuthn 身分認證。
4. 「鎖定」與「中斷連線」保留密文。「清除裝置授權」另刪除這個瀏覽器的財務密文與外層金鑰。它不會刪除系統密碼管理器中的通行密鑰，也不會撤銷伺服器金鑰。作業系統可能同步通行密鑰，無法保證硬體綁定。iPhone 由系統決定 Face ID、Touch ID 或裝置密碼，網站不能強制只用 Face ID。

## 測試與實機門檻

依 README 先啟動 3002 的模擬建置。另在終端機執行以下指令，以同一個假端點檢查未設定核准來源的一般建置及單一金鑰寫入。

```sh
normal_dir=$(mktemp -d)
VITE_FINANCE_ENDPOINT=https://script.google.com/macros/s/financeMock/exec npx vite build --outDir "$normal_dir/adam_os"
python3 -m http.server 3003 --bind 127.0.0.1 --directory "$normal_dir"
```

另執行 `node finance.security.test.mjs`。測試使用臨時隨機金鑰、攔截的網路請求與 Chromium 虛擬驗證器。不得在這些頁面輸入真實金鑰。

正式開放前，還要在隔離 HTTPS 測試來源以虛構資料驗證 iPhone Safari 及主畫面模式的 PRF、取消、裝置密碼替代、背景超時、跨頁鎖定、重新開機、金鑰撤銷、清除網站資料與同步到另一裝置的行為。另須通過 Google 身分和帶憑證的 CORS 驗收。若要求伺服器強制 30 分鐘到期，需再設計伺服器驗證挑戰、短效權杖及撤銷流程，先確認登入方式變更。

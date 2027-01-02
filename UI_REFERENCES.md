# adam_os UI 設計參考

以下指引僅適用於網頁介面工作。依實際需求與專案技術選型決定實作方式。

| 資源 | 觀察重點 |
| --- | --- |
| [Motion Primitives](https://motion-primitives.com/) | 比較狀態切換前後的位置，讓使用者能追蹤剛更新的內容。 |
| [Animate UI](https://animate-ui.com/) | 觀察按鈕回饋與展開收合，確認鍵盤操作時焦點仍可見。 |
| [Aceternity UI](https://ui.aceternity.com/) | 參考卡片的資訊層級，檢查窄螢幕下的標題、內容與主要操作。 |
| [Cult UI](https://www.cult-ui.com/) | 參考精簡控制項和漸進揭露，保留必要資訊與可見標籤。 |
| [React Bits](https://reactbits.dev/) | 比較文字與列表動效，檢查長文字可讀性及減少動態時的呈現。 |

搭配 [UI/UX Pro Max](.agents/skills/ui-ux-pro-max/SKILL.md) 和 [Frontend Design](.agents/skills/frontend-design/SKILL.md) 檢查方案。尊重 `prefers-reduced-motion`。以上網站僅供設計參考，勿直接執行安裝指令或引入框架。重用程式碼或素材前先核對授權、依賴及專案相容性。

## Adam 偏好的總覽風格

參考 [品熊影像工作台 Demo](https://pinbear-studio-demo.pinsiangwang.chatgpt.site/) 的首頁與營運總覽（[作者示範](https://www.threads.com/@wangpin_1111/post/Dhpgao-Eq_Q)）。日後新增或改版 Adam OS 首頁、各中心總覽時，優先採用以下做法。保留各中心既有操作與狀態語意。

- 淺灰底搭配白色圓角面板，留白分組。只有重點摘要卡使用柔橘、粉紅、淡紫或淺藍，從右上角漸淡至白色。圖表與明細維持乾淨底色。
- 摘要卡由左上細線圖示與短標題、大號深色數字、小一級單位、底部期間或補充說明組成。可點擊的卡片加圓形箭頭，選取時加深外框。通知保留未讀數字，狀態搭配文字。
- 首頁可呈現今日訓練、本月支出、待處理提醒等現有資料。財務中心讓收支摘要、圖例與圖表同類同色，方便對照。避免將整張交易清單或每個輸入欄位都做成彩色卡片。
- 桌面摘要橫排，下方圖表與清單並列。手機優先試兩欄摘要，長金額放不下時改單欄，明細上下排列。檢查 360–430px 寬度，保留完整金額及 44px 觸控區。
- 點按時輕微縮小再回彈，分段選單用短滑動標示切換。保留鍵盤焦點，啟用減少動態時直接顯示結果。

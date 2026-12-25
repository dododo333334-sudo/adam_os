# Adam OS 設計系統
跨專案複用時引入 Tailwind 4、src/ui/tokens.css 和 src/style.css，複製 src/ui，依 package.json 安裝 Radix、dnd-kit、Lucide、CVA、clsx 與 tailwind-merge。Button 源自 shadcn/ui new-york-v4，Sheet 使用 Radix Dialog。
- html.dark 切換深色。以 --bg、--card、--ink、--sub、--line 定義底色、表面、主文、次文和邊界。--blue 表示操作。分類依 model.ts 的 colors 使用玫紅、綠、橙、藍、紫、灰藍、靛色，色彩搭配圖示與文字。
- 系統無襯線字，內文 15px，狀態 12px，區段標題 18–20px，手機主標 24px。SVG 預設 20px，線寬 1.85。
- 間距基準 4px，手機外距 18px、卡距 12px。桌面寬度上限 1160px、卡距 18px。panel 使用 --radius 和 --shadow，避免巢狀陰影。
- Button 用 primary 儲存，刪除用 danger 並確認。手機排序把手保留 44px。入場 240ms，按壓縮放至 97%，遵守減少動態效果偏好。
- 760px 以下單欄、底部安全區導覽、常用工具橫滑、底部 Sheet。至 1080px 雙欄，更寬首頁四欄、目錄三欄。

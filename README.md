# 一分鐘王國 One-Minute Kingdom

王國被困在一分鐘裡。每 60 秒，一切重置，你回到原點——**但所有人都記得你做過的事**。

城門需要守衛長、長老、商人與鐘樓匠四人同時同意才能打開。你沒有武器，只有別人的記憶：
送禮、幫忙、守約……或者說謊、恐嚇、操縱人心。謊言會傳出去，善意也會。

## 玩法
- **桌面**：WASD / 方向鍵移動，Shift 疾跑，E 互動，拖曳滑鼠環繞鏡頭，滾輪縮放
- **手機**：虛擬搖桿 + 互動鈕
- 每輪廣場上有一顆蘋果與一朵花，只能帶一件
- 米拉的話會傳到長老耳中；湯姆的八卦會傳給商人與守衛長
- 承諾了就要在這一分鐘內兌現，否則他會記得你失約
- 對話時時間暫停；記憶存在瀏覽器 localStorage，關掉分頁也不會忘

## 執行
靜態網站，任一靜態伺服器即可：

```bash
python3 -m http.server 8000
# 開 http://localhost:8000
```

Three.js 已 vendored 在 `lib/`（MIT），不需網路、不需 build。

## 結構
- `index.html` — UI 與樣式
- `src/main.js` — Three.js 場景、角色、輸入、對話、循環
- `src/memory.js` — NPC 記憶系統（純邏輯，可測試）
- `tests/memory.test.mjs` — `node tests/memory.test.mjs`
- `docs/DESIGN.md` — 完整設計文件與分階段計畫
- `docs/PROGRESS.md` — 開發進度與已知問題

## 狀態
v0.1 垂直切片：3D 廣場、6 位 NPC、60 秒循環、記憶與八卦、開門結局。
下一步見 `docs/DESIGN.md` 分階段計畫。

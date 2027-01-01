# Kart Analyzer — Alfano 7 數據分析

在瀏覽器裡分析 Alfano 7 碼表匯出的 `.alf2` 檔：圈速、分段、賽道圖、遙測曲線、G-G 圖、
車載影片同步播放與儀表匯出、理論最佳圈影片。數據和影片都只在本機瀏覽器處理，不會上傳。

網站：<https://wfa-joshhsieh.github.io/Kart-analyzer/>（GitHub Pages，main 分支直接發布）

## 不需要建置

這是純靜態網站：沒有 npm、沒有打包工具。改完檔案推到 main，GitHub Pages 一兩分鐘後就會更新。
本機測試只要在專案根目錄開一個簡單的伺服器（直接雙擊 index.html 開啟時，離線功能與部分瀏覽器功能不會動）：

```
python3 -m http.server 8000
# 打開 http://localhost:8000/
```

## 檔案結構

```
index.html          頁面骨架（所有區塊的 HTML）；最後依序載入 js/
css/                樣式，依 index.html 裡的順序載入（後面的規則會蓋過前面的）
js/                 程式，依 index.html 裡的順序載入
sw.js               離線用的 service worker（網路優先，離線時用快取）
manifest.webmanifest、icons/、fonts/   PWA 安裝、圖示、字型
tests/              檢查與測試（見下方）
```

### js/

| 檔案 | 內容 |
|---|---|
| `core.js` | 共用小工具（`$`、`esc`、`fmt`）、版面設定 `LY`（localStorage）、狀態 `S`、通道清單 `CH`、顏色 |
| `env.js` | 執行環境：GitHub 網頁版或 Claude artifact。下載（`saveFile`）、確認對話框（`askOk`）在這裡切換 |
| `parse.js` | 讀取 `.alf2`：解壓縮、每圈資料、單位換算（見下方） |
| `storage.js` | 本機儲存（IndexedDB）、載入檔案 |
| `laps.js` | 選圈、基準圈、對齊前處理（`prep`）、內插（`interp`） |
| `side.js` | 節次（圈速表）、通道按鈕、分段按鈕 |
| `charts.js` | 遙測曲線繪圖 |
| `map.js` | 賽道圖、G-G 圖、讀數、重畫排程（`draw`）、分段比較表 |
| `analysis.js` | GPS 對齊到基準圈（`alignTo`）、最快圈 vs 理論圈（`analyze`）、彎道偵測（`corners`）、區段分析（`secWin`、`secStats`） |
| `app.js` | 分頁切換（`setTab`）、`refresh`、圖表與賽道圖的滑鼠操作、檔案拖放 |
| `video-slots.js` | 影片欄位：載入、對齊、理論圈片段（`theoSegs`）、時間換算（`slotT`、`slotVT`）、狀態文字 |
| `theo-page.js` | 理論單圈頁：節次、區段比較卡片、影片跳轉（`tvJump`） |
| `video-sync.js` | 同步播放迴圈（`loop`）。數據比較頁按圈內時間同步；理論單圈頁兩支都原速，每段起點重新對齊（`tvSecMap`） |
| `layout.js` | 版面：欄位、拖曳排序、寬度與高度、全螢幕 |
| `overlay.js` | 影片上的儀表（速度錶、G、曲線、賽道小圖、DELTA） |
| `export.js` | 匯出影片：錄製、碼率（一分鐘 99 MB 為上限）、並排 |
| `backup.js` | 備份匯出與匯入 |
| `boot.js` | 啟動：讀回上次的數據、提示重新選影片、註冊 service worker |

**重要：這些是一般的 `<script>`，不是 ES 模組。** 所有檔案共用同一個全域範圍，所以：

- 一個檔案裡定義的函式和變數，其他檔案都直接用得到（不用 import）。
- **最外層的名稱不能重複。** 同名的 `const`/`let` 會讓整頁打不開；同名的 `function` 會悄悄被後面的蓋掉。
  `node tests/check.mjs` 會檢查這件事。
- 載入時就會執行的程式（不是包在函式或事件裡的），只能用到**前面**檔案定義的東西。
  新增檔案時，把它放在 index.html 裡正確的位置。

### 新增或改名檔案時

1. 在 `index.html` 加上 `<link>`（css）或 `<script>`（js）。
2. 在 `sw.js` 的 `SHELL` 清單加上同一個路徑，並把 `CACHE` 的版本號加一（例如 `v2` → `v3`）。
   漏了的話，網站有網路時正常、離線時會缺檔案。
3. 執行 `node tests/check.mjs`。

## .alf2 的單位換算（parse.js）

| 欄位 | 換算 |
|---|---|
| Speed GPS | ÷ 10 → km/h |
| Lat. / Lon. | ÷ 1 000 000 → 度 |
| Lat./Lon. 25Hz | 16 位元有號差值 ÷ 1 000 000，加在 10 Hz 座標上 |
| Gf. X（側向 G） | (值 − 1000) ÷ 77 → g（依 GPS 校正） |
| Gf. Y（縱向 G） | (1000 − 值) ÷ 100 → g |
| Orientation | ÷ 100 → 度 |
| T1（水溫） | ÷ 10 → °C |
| Partiel | 分段編號（S1、S2…的切換點） |

取樣率 10 Hz。距離由 GPS 座標累加。

## 兩個版本

- **GitHub 網頁版**（這個 repo）是唯一的原始碼。
- **Claude artifact 版**是從這個 repo 原樣複製過去的，不另外修改。程式在 `env.js` 判斷自己是不是在 artifact 裡：
  下載改用 claude.ai 的存檔視窗、確認對話框改用頁面內的對話框、不開檔案選擇器的「記住影片」功能、不註冊 service worker。
  artifact 另外附了一份 `samples.json` 範例數據（GitHub 版沒有，開啟時是空白頁）。

## 測試

**每次推送自動跑**（`.github/workflows/check.yml`）：

```
node tests/check.mjs
```

檢查 js 語法、index.html 引用的檔案都存在、`sw.js` 離線清單完整、最外層名稱沒有重複。

**瀏覽器整合測試**（本機跑，需要數據）：

```
pip install playwright && playwright install chromium
# tests/data/ 放兩個 .alf2 和 test.mp4（說明在 tests/regression.py 開頭；這個資料夾不會上傳）
python3 tests/regression.py
```

會實際開網頁：載入數據、區段分析、影片對齊、全螢幕、同步播放、兩個頁面的匯出、
理論單圈頁每一段的跳轉位置（兩支影片在賽道上的距離要小於 6 m）、重新整理後數據還在、離線開啟。

## 還原

拆檔前（單一 index.html）的版本保存在 Release「v0.9 Pre release」，標記是 `v1.0`（commit `266c5f1`）：
<https://github.com/WFA-JoshHsieh/Kart-analyzer/releases/tag/v1.0>

- 只想看或下載舊版：在那個 Release 頁面下載「Source code」。
- 要把網站退回舊版：從標記 `v1.0` 開一個分支，再開 PR 合併回 main；或在 GitHub 上 Revert PR #3 的合併。

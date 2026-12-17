# BEYOND THE CRATE 專案筆記

## 用途與目前狀態

本專案是高科技設備到貨檢查的互動教材。使用者可透過七層拆箱、31 個熱點與事故劇本，練習辨識異常、保存證據及記錄收貨當時的觀察。v1.2 加入實務測驗與 POD 簽收異常註記產生器，並調整手機版標題及底部聲明的排版。

正式版本 v1.2 已上線（2026-12-16 臺北時間）。Gary 已核准雙語測驗及 POD 文案，夥計已核准合併與上線，`release/v1.2` 已合併至 `main`。上線前改採 Playwright 在 Chromium 與 WebKit（含 iPhone 390 × 844）測試通過作為發布條件，不另設預覽站。

目前正式版本為 v1.3，已於 2026-12-17 臺北時間經夥計驗收及 Gary 核准後，由 `release/v1.3` 合併至 `main` 上線。

Codex 用量：gpt-6.2-sol（medium）一次執行，非快取 token 104,547（含快取輸入共 1,043,965）。Claude Code 0%。執行到 10 萬 token 檢查點時停止，等待夥計評估。

實測（Chromium 375 × 667）：有效 3D 顯示高度中文由 236 px 增至 405 px，英文由 162 px 增至 391 px。Playwright 六個專案 126 項通過、6 項依設計略過，qa/verify-v11.mjs 在 390 及 1440 皆通過。

已修問題：375 × 667 英文版副標題第二行與右上語言切換鈕重疊（由夥計於 `549fc68` 直接以 CSS 修正並重測通過，未額外消耗 Codex token）。

- [正式網站](https://gamnia2002-maker.github.io/beyond-the-crate/)
- [程式碼儲存庫](https://github.com/gamnia2002-maker/beyond-the-crate)

## 架構

| 檔案或目錄 | 用途 |
| --- | --- |
| `index.html` | 頁面結構、語言切換、面板、表單、底部聲明及署名。 |
| `style.css` | 場景與面板排版、安全區、換行、觸控範圍及減少動態效果。 |
| `main.js` | 載入資料，管理層級、運鏡、熱點、透視、事故劇本、面板及 `window.__app`。 |
| `js/scene.js` | 程序化建立模型、材質、損傷變體及事故路徑。 |
| `js/i18n.js` | 管理語言偏好，以及共用介面、導覽、劇本與畫布標籤的雙語文字。 |
| `js/evidence.js` | 現場取證清單、檢查狀態、備註、熱點指引、拍攝圖卡及精簡聲明。 |
| `js/report.js` | 到貨檢查紀錄、POD 分組匯入、列印版面及純文字複製。 |
| `js/quiz.js` | 根據選項 ID 判分，顯示解析及結果，保留語言切換前的作答進度。 |
| `js/pod.js` | 組合兩組異常及使用者輸入，更新雙語預覽，處理輸入驗證、清除及複製。 |
| `data/hotspots.json`、`data/hotspots.en.json` | 熱點位置、鏡頭及教學文字。英文內容以熱點 ID 對應。 |
| `data/quiz.json` | Q01 至 Q05 的雙語題目、選項、答案 ID、解析、分級及 E04 和 B05 的數值說明。 |
| `data/evidence.json` | v1.3 核准雙語文案，由網站在執行時以相對路徑載入。 |
| `tools/build-evidence.mjs` | 從 Gary 核准的文案擷取雙語內容，驗證項目數量、熱點 ID 及關聯項目。 |
| `assets/photo-guides/` | 由既有 3D 場景擷取的四張 JPEG 圖卡，由協調者產生。 |
| `data/pod.json` | POD01 至 POD11 的雙語項目、分組、範本、介面文字及提醒。 |
| `vendor/` | 隨站提供的 Three.js 及 OrbitControls。 |
| `package.json`、`package-lock.json` | 瀏覽器測試相依套件與 npm 指令。網站本身無建置步驟。 |
| `playwright.config.mjs`、`tests/` | 本機 HTTP 測試伺服器、桌面及手機瀏覽器設定與測試。 |
| `qa/measure-3d.mjs` | 依標頭、層級卡片、層級導覽與頁尾位置量測有效 3D 顯示高度。 |
| `qa/capture-photo-guides.mjs` | 透過 Chromium 與既有場景擷取四張拍攝示例。 |
| `tests/evidence.spec.mjs`、`tests/hotspot-evidence.spec.mjs`、`tests/report.spec.mjs`、`tests/small-screen.spec.mjs`、`tests/static-safety.spec.mjs`、`tests/evidence-data.test.mjs` | v1.3 資料、介面及瀏覽器測試。 |
| `qa/verify-v11.mjs` | 用真實 Three.js 幾何及替代 DOM、繪圖器驗證場景狀態。 |

## Gary 核准的規則

- 網站提供臺灣繁體中文與英文。網址參數 `?lang=zh` 或 `?lang=en` 優先於 `localStorage` 的 `btc-lang`。切換語言時保留場景、測驗和 POD 工具狀態。
- 底部雙語教育用途聲明與 Gary Chen 署名須保持可見。保留核准的共用數據示意聲明，以及 E04 與 B05 面板的數值說明。
- 網站以純靜態檔案部署到 GitHub Pages。所有網站資源使用相對路徑。設備與監測數值均為虛構，避免使用品牌名稱。
- 小測驗及 POD 文案存放於各自的 JSON。文案上線前須經 Gary 定稿，日後修改亦須經確認。測驗每題 20 分，答錯或未作答為 0 分，總分為答對題數乘以 20。
- POD 工具只組合實際觀察及使用者輸入的資料，不判定肇因、責任歸屬、損害金額或承保責任。初始項目均未勾選，日期及時間、箱號與至少一項異常齊備後才能複製。輸入只在目前頁面處理，不儲存或上傳。自由輸入內容會依原文帶入兩種預覽。
- 只有在夥計及 Gary 都核准後，才可更新 `main` 分支及正式網站。

## 夥計核准的 v1.2 決定

- 熱點中的品牌名稱（ShockWatch、TiltWatch）已改為通用名稱「衝擊指示器」「傾倒指示器」（英文 SHOCK INDICATOR、TILT INDICATOR），此變更保留。
- 文案檔中的工程規格說明（例如各題「關聯內容」、「上述配分為測驗規則」等）不顯示在頁面上。
- 測驗作答回饋的正確答案顯示格式為英文「Correct Answer: B. …」、中文「正確答案：B. …」，並由 `tests/quiz.spec.mjs` 驗證。
- POD 註記分為「交貨時外觀檢查」（POD01 至 POD06）與「拆箱過程發現」（POD07 至 POD11）兩組，沒有勾選的組別不顯示該組句子。

## v1.3 實作決定

- 取證清單 13 項的初始及重設狀態均為待確認。熱點、模型狀態、透視、層級、劇本、濕度及測驗與實際檢查紀錄分離。
- 檢查狀態、備註及檢查紀錄僅保留在目前頁面的記憶體，切換語言時保留原始輸入。POD 的交貨時與拆箱時觀察分組呈現。
- 以 `@media print` 產生列印版面，保留全部檢查項目及完整免責聲明。由瀏覽器處理列印及 PDF 儲存，並提供純文字複製。
- 所有資料及圖卡皆使用網站內相對路徑。工具不提供上傳、外部請求或雲端儲存。
- 寬度不超過 430 px 且高度不超過 740 px 時，例如 375 × 667，頁尾常駐精簡聲明、展開按鈕及 Gary Chen 署名。按鈕可展開兩段完整聲明。
- 核准文案的 A 至 E 節提供頁面內容，F 節僅用於工程及驗收。工程提醒及統計規則不顯示於頁面。原有三則場景免責聲明沿用 `js/i18n.js`。

## POD 雙語輸出範例

選取 POD01、POD03、POD05。木箱編號為 `DEMO001`，補充紀錄留空。以下日期、時間及箱號均為虛構。在介面中，兩種輸出皆保留使用者輸入的日期及時間原文。下列範例分別採用中文及英文日期輸入格式。

**中文註記**

日期及時間：2026/12/15 10:30（UTC+8）。木箱編號：DEMO001。交貨時經外觀檢查，發現下列異常：木箱有穿刺破洞；鋼帶斷裂或鬆脫；衝擊指示器已觸發。本次僅依當時可觀察之貨物外觀狀況簽收，未經完整檢查之內容物狀況及實際損害範圍尚待進一步確認，保留相關求償權利。

**英文註記**

Date and time: 15 December 2026, 10:30 (UTC+8). Crate No.: DEMO001. The following abnormalities were observed during external inspection at delivery: Puncture damage observed on the wooden crate; Steel strapping found broken or loose; Shock indicator activated. Receipt is acknowledged based solely on the externally observable condition of the cargo at the time of receipt. The condition of any contents not fully inspected and the extent of any damage remain subject to further inspection. All rights and remedies are reserved.

### 只勾選拆箱過程發現（POD07、POD10）

**中文註記**

日期及時間：2026/12/15 10:30（UTC+8）。木箱編號：DEMO001。拆箱過程中發現下列異常：緩衝材破損或明顯壓縮；濕度指示卡出現變色。本次僅依當時可觀察之貨物外觀狀況簽收，未經完整檢查之內容物狀況及實際損害範圍尚待進一步確認，保留相關求償權利。

**英文註記**

Date and time: 15 December 2026, 10:30 (UTC+8). Crate No.: DEMO001. The following abnormalities were found during unpacking: Cushioning material found damaged or visibly compressed; Color change observed on the humidity indicator card. Receipt is acknowledged based solely on the externally observable condition of the cargo at the time of receipt. The condition of any contents not fully inspected and the extent of any damage remain subject to further inspection. All rights and remedies are reserved.

### 兩組都有勾選（POD01、POD05、POD10）

**中文註記**

日期及時間：2026/12/15 10:30（UTC+8）。木箱編號：DEMO001。交貨時經外觀檢查，發現下列異常：木箱有穿刺破洞；衝擊指示器已觸發。拆箱過程中發現下列異常：濕度指示卡出現變色。本次僅依當時可觀察之貨物外觀狀況簽收，未經完整檢查之內容物狀況及實際損害範圍尚待進一步確認，保留相關求償權利。

**英文註記**

Date and time: 15 December 2026, 10:30 (UTC+8). Crate No.: DEMO001. The following abnormalities were observed during external inspection at delivery: Puncture damage observed on the wooden crate; Shock indicator activated. The following abnormalities were found during unpacking: Color change observed on the humidity indicator card. Receipt is acknowledged based solely on the externally observable condition of the cargo at the time of receipt. The condition of any contents not fully inspected and the extent of any damage remain subject to further inspection. All rights and remedies are reserved.

## 測試與已知限制

v1.2 在 375 × 667 的有效 3D 顯示高度為中文 236 px、英文 162 px。v1.3 驗收門檻為中文 284 px、英文 195 px。使用 `npm run test:small` 執行兩個小螢幕專案。

v1.1 的 `.gitignore` 曾忽略整個 `qa/`，因此 `verify-v11.mjs` 未納入該版提交。v1.2 保留腳本，該目錄內只忽略 PNG 及 JPG 截圖。Codex 的沙箱曾阻擋本機 HTTP 伺服器及無頭 Chrome 的通訊端。若執行環境遇到同樣限制，由協調者在沙箱外執行瀏覽器測試。本機以軟體繪圖（SwiftShader）執行 Chromium 1440 桌面測試時很慢，主機負載高時可能逾時，因此設定為單一 worker、每項測試 180 秒上限。Linux 上若 WebKit 缺少系統套件，可執行 `npx playwright install-deps`。

| 測試 | 驗證功能 |
| --- | --- |
| `tests/regression.spec.mjs` | 開場、七層切換、熱點、正常與受損、濕度、衝擊曲線、透視、劇本、清單、導覽、語言保存及底部聲明。 |
| `tests/mobile.spec.mjs` | 雙語換行、底部署名、安全區內的版面寬度、手機觸控範圍及 375 × 667 視窗。 |
| `tests/quiz.spec.mjs` | 核准題目、選項 ID 判分、逐題解析與「Correct Answer:」／「正確答案：」分隔格式、三種分級、語言切換與重新測驗。 |
| `tests/pod.spec.mjs` | 兩組異常的雙語組合、固定順序、必要欄位、補充紀錄、複製成功與失敗、切換語言及清除。 |
| `tests/pod-literal.spec.mjs` | POD 兩組範本句與分組標題逐字比對，以及只勾第一組、只勾第二組、兩組都勾的中英文完整輸出。 |
| `tests/evidence.spec.mjs` | 三組 13 項、四種狀態、雙語切換、確認重設、3D 與測驗隔離。 |
| `tests/hotspot-evidence.spec.mjs` | 31 個熱點的雙語拍攝角度、保留證物、關聯 ID 及定位。 |
| `tests/report.spec.mjs` | 全部檢查項目、POD 分組、列印及文字順序、免責聲明、複製備援。 |
| `tests/small-screen.spec.mjs` | 375 × 667 有效 3D 高度、觸控範圍、完整聲明與語言切換。 |
| `tests/static-safety.spec.mjs`、`tests/evidence-data.test.mjs` | 同源請求、禁止字串及簡體字檢查。 |
| `qa/verify-v11.mjs` | 全部熱點與層級、六個劇本步驟及語言切換前後的三維狀態。 |

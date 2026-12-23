# BEYOND THE CRATE 專案筆記

## 用途與目前狀態

本專案是高科技設備到貨檢查的互動教材。使用者可透過七層拆箱、31 個熱點與事故劇本，練習辨識異常、保存證據及記錄收貨當時的觀察。v1.2 加入實務測驗與 POD 簽收異常註記產生器，並調整手機版標題及底部聲明的排版。

正式版本 v1.2 已上線（2026-12-16 臺北時間）。Gary 已核准雙語測驗及 POD 文案，夥計已核准合併與上線，`release/v1.2` 已合併至 `main`。上線前改採 Playwright 在 Chromium 與 WebKit（含 iPhone 390 × 844）測試通過作為發布條件，不另設預覽站。

目前正式版本為 v1.5，已於 2026-12-24 臺北時間經夥計審閱及 Gary 核准後，由 `feature/v1.5-immersive-cargo-inspection` 透過 PR #2 以合併提交 `130ab89e1428c5eadfe8994dde9796c1bed271de` 合併至 `main` 並上線。合併前完整多裝置 Playwright 回歸為 144 項通過、6 項依設計略過、0 項失敗。GitHub Pages 與 Cloudflare Pages 兩個線上網址均已確認提供 v1.5。前一正式版本 v1.4 Phase 1，已於 2026-12-23 臺北時間經夥計審閱及 Gary 核准後，由 `feature/v1.4-3d-realism-phase1` 透過 PR #1 合併至 `main` 上線。v1.3 已於 2026-12-17 臺北時間經夥計驗收及 Gary 核准後，由 `release/v1.3` 合併至 `main` 上線。

Codex 用量：gpt-6.2-sol（medium）一次執行，非快取 token 104,547（含快取輸入共 1,043,965）。Claude Code 0%。執行到 10 萬 token 檢查點時停止，等待夥計評估。

實測（Chromium 375 × 667）：有效 3D 顯示高度中文由 236 px 增至 405 px，英文由 162 px 增至 391 px。Playwright 六個專案 126 項通過、6 項依設計略過，qa/verify-v11.mjs 在 390 及 1440 皆通過。

已修問題：375 × 667 英文版副標題第二行與右上語言切換鈕重疊（由夥計於 `549fc68` 直接以 CSS 修正並重測通過，未額外消耗 Codex token）。

- [正式網站](https://gamnia2002-maker.github.io/beyond-the-crate/)
- [正式網站（Cloudflare Pages）](https://beyondthecrate.pages.dev)
- [程式碼儲存庫](https://github.com/gamnia2002-maker/beyond-the-crate)

## v1.5 Round 2（已提交為 `f7eb882`，已於 2026-12-24 經 PR #2 合併並上線）

分支 `feature/v1.5-immersive-cargo-inspection`，以 Round 1 的 `9799d73` 為基礎。沒有新增 Service Worker（保留給 v1.6）、外部資源、CDN 或 GLB。31 個熱點的座標、七層順序、測驗、POD、13 項清單與檢查紀錄的內容均未更動。

### 變更內容

- 材質：緩衝泡棉加入微孔、切割邊與壓縮陰影。乾燥劑包改為不織布外觀，含封邊與印刷標示。鋁箔加入熱封壓紋。
- 損傷細節：穿刺與斷裂處改為木纖維斷面，水痕、黴斑與鏽蝕改為不規則分布並區分亮面與霧面，設備外殼的凹痕加入擦痕。僅提升既有損傷的呈現，未新增損傷事實、肇因或承保判斷。
- 拆箱動態：木箱起吊與傾斜、帆布掀摺、PE 膜拉伸與回彈、鋁箔皺褶，均由程序化變形與緩動完成，沒有使用布料引擎。切換途中可反向或中斷。
- 事故劇本：六個步驟共用同一取景。往下一步時，貨叉接近、接觸、貨物晃動再靜止，該步驟對應的損傷於接觸時出現。開啟減少動態效果時直接顯示結果。
- 收貨區環境：環氧地坪、安全標線、低對比的遠處廠房、棚燈反射與承載點接觸陰影，沒有任何商標。
- 手機單手操作：上一層與下一層移至右下角。390 × 844 為 60 × 48 px，375 × 667 為 52 × 44 px。「正常／受損」固定在熱點面板底部，捲動或收合時仍可使用。按鈕旁的誤觸不會轉動模型，觸控旋轉速度降為 0.72。
- 畫質選單：`自動`／`高畫質`／`流暢`（英文 `Auto`／`High`／`Smooth`），預設為自動，選擇存於 `localStorage` 的 `btc-quality`。
- 效能：同一個動作觸發的多次重繪合併為一次。`setLang` 在語言未變時直接返回。

### 架構說明

- 變形由 `ClothMaterial`、`FilmMaterial` 與 `FoilMaterial` 的頂點著色器處理，數值來自 `js/realism-utils.js` 的共用 uniform。`refreshMaterials` 會複製材質，因此客製著色器必須寫在材質子類別內。
- `main.js` 的 `removed` 記錄每層離場程度，0 為原位，1 為離場。`world.setRemoval(name, r)` 設定姿態。層級隱藏後會回到原位姿態，讓熱點錨點維持原座標。
- `render()` 立即更新狀態與圓點，實際繪圖由 `tick()` 在下一格執行一次。需要立即繪圖時使用 `draw()`。
- `createInspectionBay` 直接加入場景，不屬於貨物根節點，因此不影響取景計算。

| 畫質 | DPR 上限（手機／桌機） | 陰影貼圖（桌機） | 廠房細節 | 碎屑數量（手機／桌機） |
| --- | --- | ---: | --- | ---: |
| 自動 | 1.5／2 | 1024 | 有 | 16／28 |
| 高畫質 | 2／2.5 | 2048 | 有 | 36 |
| 流暢 | 1 | 512 | 無 | 0 |

自動模式在影格持續過慢時，只會逐級降低 DPR。各級畫質皆不影響核心變形、主要光線與損傷特徵。手機維持不使用即時陰影，因此陰影貼圖設定只對桌機有作用。`window.__app.setQuality(tier)` 與 `window.__app.qualityState()` 供測試使用。

### 測試調整

- `tests/hotspot-evidence.spec.mjs`：Round 1 版本在 SwiftShader 超過 180 秒上限，原因是每次開啟熱點都同步繪製多格畫面，且每次讀取都需往返瀏覽器。現在於單次頁面呼叫內完成 31 個熱點 × 2 種語言，再逐項比對。清單按鈕的點擊、焦點與狀態檢查維持不變。
- 新增 `tests/quality.spec.mjs`：畫質預設值、雙語標籤、設定保存，以及「正常／受損」在捲動與收合後仍可使用。

### 驗證狀態

- 第二輪動態驗收（Stage 2B，2026-12-24 臺北時間）：以與 v1.4 基準相同的固定鏡位擷取 10 張 1280 × 800 截圖與 30 秒 1280 × 720、15 fps 影片，並合成左右並排的 v1.4 與 v1.5 對照影片。另擷取 iPhone 390 × 844 中英文截圖，右下角上一層／下一層為 60 × 48 px，畫質選單顯示三檔選項，頁面無主控台或程式錯誤，`scrollWidth` 與 `clientWidth` 皆為 390，沒有水平溢出。
- `npm run test:evidence-data`：1 項通過，0 項失敗。
- 完整多裝置 Playwright 回歸（六個專案，共 150 項）：144 項通過、6 項依設計略過、0 項失敗，耗時 18.2 分鐘。`tests/hotspot-evidence.spec.mjs` 在六個專案皆通過，最慢為 `chromium-desktop` 的 10.8 秒，未再發生 SwiftShader 逾時。新增的 `tests/quality.spec.mjs` 兩項測試在六個專案皆通過。
- 略過的 6 項皆為依裝置條件設計的略過：桌機兩個專案略過觸控目標尺寸測試與小螢幕測試，390 手機兩個專案略過小螢幕測試。
- 尚未驗證：`qa/verify-v11.mjs`、實機觸控與實機影格時間。
- `assets/photo-guides/` 的四張圖卡仍為舊版場景。
- 合併與上線（2026-12-24 臺北時間）：Gary 核准後，PR #2 以合併提交 `130ab89e1428c5eadfe8994dde9796c1bed271de` 合併至 `main`。GitHub Pages 部署 run `51465923196` 完成且結果為 success。
- 線上複查：GitHub Pages（https://gamnia2002-maker.github.io/beyond-the-crate/）與 Cloudflare Pages（https://beyondthecrate.pages.dev）的 `index.html`、`js/scene.js`、`js/realism-utils.js`、`main.js`、`style.css`、`js/i18n.js` 及 `data/hotspots.json` 均與本機 `main` 的內容雜湊一致。兩個網址在桌機 1280 × 800（Chromium）與 iPhone 390 × 844（WebKit）皆回傳 HTTP 200，主控台錯誤、頁面錯誤、WebGL 錯誤與失敗的網路請求皆為 0。第一層外箱顯示 13 個熱點，含外貼的 B01、B02、B03，切換至第二層後三者隱藏，再回第一層正常。畫質選單可在三檔間切換並保存設定，中英文標籤正確。iPhone 390 × 844 的 `scrollWidth` 與 `clientWidth` 皆為 390，上一層／下一層位於右下區域，尺寸 60 × 48 px。

## v1.5 Round 1（已提交為 `9799d73`）

分支 `feature/v1.5-immersive-cargo-inspection`，從 `main` 的 `d72cab5` 開出。本輪只處理下列三項。

### 變更內容

- 外箱指示器：移除第二層懸浮的小木板。B01、B02、B03 改貼在木箱正面外側同一片板材上（y = 1.53，x 依序為 0.55、1.08、0.20），避開垂直框條、鋼帶、搬運標誌、箱號標籤與 A09 釘痕。三者屬於 `cratePanel_front`，會隨正面箱板移動及消失，熱點層級改為 1。B05 與 E04 的位置及層級不變。
- 指示器外觀：背膠墊、導角塑膠外殼、印刷面板、視窗邊框與透明罩。受損時 B01 為紅色指示管，B02 為兩顆紅色珠，B03 為矩形殘膠與翹起的紙屑。B03 正常時為完整的備用指示器。
- 點選方式：在第一層可直接點選指示器模型開啟熱點（`main.js` 的 `pickIndicator`），原有圓點維持不變。
- 外層 PE 膜：改為沿外圍連續纏繞的單層薄膜，貼圖含螺旋重疊帶、斜向張力皺褶與邊緣收束。D01 維持原位置及約 0.29 × 0.18 的開口，改為不規則撕裂邊緣、拉伸泛白與捲曲翻片。內層仍使用原有的 `pe` 材質。
- 薄膜材質：`ClearPlasticMaterial` 繼承 `MeshPhysicalMaterial`，讓高光不隨薄膜透明度一起變淡。未使用 `transmission`，因為它會讓每一格多繪製一次不透明場景。薄膜不再投射實心陰影。
- 防水帆布：織紋 `map`、`normalMap`、`roughnessMap`，加上縫線接片、摺邊、金屬扣眼、垂墜褶皺與摺痕。屋面、圓角與垂邊共用同一個高度函式，A04 凹陷時整體重新計算。A08 維持原破口範圍，只在破口周圍加入磨損與鬆脫紗線。
- 第二層說明文字：該層只剩資料記錄器，因此中英文說明由指示器改為記錄器。新文案待 Gary 確認。
- 新貼圖均以固定種子產生並快取，手機使用較低解析度。未新增外部資源或模組檔案。

### 驗證狀態

- 本輪執行環境未核准 `node`、`npm` 與 `npx`，因此 `test:evidence-data`、`qa/verify-v11.mjs`、Playwright 及畫面截圖均尚未執行。程式只經過靜態檢視，須完成上述驗證後才能交付審閱。
- `tests/regression.spec.mjs` 新增一項測試，確認 B01 至 B03 屬於第一層，並在第二層隱藏。此測試同樣尚未執行。
- `assets/photo-guides/` 的四張圖卡仍為舊版場景，待第一輪視覺確認後再決定是否重新擷取。

## v1.4 Phase 1 工業級 3D 擬真升級（已於 2026-12-23 合併並上線）

分支 `feature/v1.4-3d-realism-phase1`，從 `main` 的 `39d2044` 開出。Gary 已核准第一輪視覺方向，第二輪及三項微調已完成。經夥計審閱及 Gary 核准後，已透過 PR #1 合併至 `main`，並於 2026-12-23 臺北時間正式上線。

### 變更內容

- 新增 `js/realism-utils.js`：以固定種子在 Canvas 上產生程序化 PBR 貼圖（木紋、金屬拉絲、粉體烤漆、真空鋁箔），含 `map`、`normalMap`、`roughnessMap`，並快取避免重複產生。另提供單段導角方塊幾何、中性工業收貨檢查區程序化棚燈 IBL（`PMREMGenerator`）及低成本接觸陰影。全部同源，無外部 GLB、CDN 或 AI 圖片。
- 第一層木箱：水平板材與垂直框條各自的方向性木紋、板材色差、木節、板縫凹槽、導角框條、沉頭螺絲及邊角護片。第二輪將板材色差柔和化並交錯分布，消除正面中段偏深的橫向色帶。
- 第二層棧板：導角承載木塊、縱樑與面板，保留叉車叉齒入口，面板加上沉頭螺栓，橡膠隔振座加上座環，木色與木箱一致。A11、A12 受損變體同步改用新木材質。
- 第五層真空鋁箔：程序化壓縮皺褶與斜向摺痕、受 IBL 影響的金屬反射、不均勻粗糙度及壓紋熱封邊。D02 穿刺、D04 封口剝離、D08 凝結水滴的受損狀態同步套用新鋁箔材質，損傷範圍與劇本事實不變。
- 第七層設備本體：工業粉體烤漆機殼、面板導角、門縫與把手、散熱百葉、固定螺絲、拉絲真空腔體與法蘭螺栓，以及鋼製底座。第二輪將邊框、縫隙與底座改為冷調深鐵灰。
- 手機分級：手機 DPR 上限 1.5，程序化貼圖解析度降低，手機版粉體烤漆省略 `normalMap`，導角幾何在手機使用較少三角形。
- `qa/verify-v11.mjs` 僅調整以載入新模組，所有斷言維持不變。

### 驗證結果

- `qa/verify-v11.mjs` 在 390 與 1440 皆通過。
- Playwright 六個專案共 132 項：125 項通過、6 項依設計略過、1 項失敗。失敗項為 `chromium-desktop` 的 `tests/hotspot-evidence.spec.mjs`，在 `skipIntro` 等待時超過 180 秒上限，單獨重跑後通過（約 2.8 分鐘），研判為當時主機負載偏高造成的逾時。
- `tests/evidence-data.test.mjs` 通過。
- 31 個熱點與 v1.3 基準比對：`parentDiffs` 為空，最大座標差 0.0。三種尺寸皆為 0 個主控台或頁面錯誤、0 個外部請求。
- 新增靜態程式碼約 15 KB（`js/realism-utils.js`），未新增圖片檔。

| 項目 | v1.3 基準 | v1.4 Phase 1 | 變化 |
| --- | ---: | ---: | ---: |
| 場景三角形（桌機） | 60,132 | 73,534 | +22.3% |
| 場景三角形（手機） | 60,132 | 67,078 | +11.6% |
| 桌機 1440 載入完成 | 8,095 ms | 10,202 ms | +26.0% |
| 桌機 1440 木箱平均影格 | 893.0 ms | 1,048.5 ms | +17.4% |
| 桌機 1440 設備平均影格 | 424.9 ms | 521.1 ms | +22.6% |
| iPhone 390 載入完成 | 1,530 ms | 2,034 ms | +32.9% |
| iPhone 390 木箱平均影格 | 236.8 ms | 263.7 ms | +11.4% |
| iPhone 390 設備平均影格 | 93.2 ms | 104.4 ms | +12.0% |
| iPhone 390 鋁箔平均影格 | 未量測 | 214.1 ms | 無基準 |
| 375 × 667 木箱平均影格 | 177.9 ms | 199.7 ms | +12.2% |
| iPhone 390 DPR | 1.5 | 1.5 | 不變 |

手機三項影格時間皆在 +15% 停損線內。iPhone 390 設備影格時間 +12.0%，未達到第二輪微調設定的 +10% 目標。桌機數據來自 Chromium SwiftShader 軟體繪圖，僅供相對比較。

### 用量

Codex gpt-6.2-sol（medium）：第一輪非快取 token 79,067（含快取共 914,118），第二輪非快取 token 98,430（含快取共 1,406,462），累計非快取 token 177,497（含快取共 2,320,580），已超過 15 萬檢查點，未達 20 萬硬停損。Claude Code 0%。

## 架構

| 檔案或目錄 | 用途 |
| --- | --- |
| `index.html` | 頁面結構、語言切換、面板、表單、底部聲明及署名。 |
| `style.css` | 場景與面板排版、安全區、換行、觸控範圍及減少動態效果。 |
| `main.js` | 載入資料，管理層級、運鏡、熱點、透視、事故劇本、面板及 `window.__app`。 |
| `js/scene.js` | 程序化建立模型、材質、損傷變體及事故路徑。 |
| `js/realism-utils.js` | 程序化 PBR 貼圖、導角幾何、工業棚燈 IBL、接觸陰影、可變形材質與收貨區環境。 |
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
| `tests/quality.spec.mjs` | 畫質選單的預設值、雙語標籤、保存與各級設定，以及固定的正常與受損切換。 |
| `tests/report.spec.mjs` | 全部檢查項目、POD 分組、列印及文字順序、免責聲明、複製備援。 |
| `tests/small-screen.spec.mjs` | 375 × 667 有效 3D 高度、觸控範圍、完整聲明與語言切換。 |
| `tests/static-safety.spec.mjs`、`tests/evidence-data.test.mjs` | 同源請求、禁止字串及簡體字檢查。 |
| `qa/verify-v11.mjs` | 全部熱點與層級、六個劇本步驟及語言切換前後的三維狀態。 |

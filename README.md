# Orbital Pioneers · 軌道先驅

以星際殖民為主題的硬科幻策略遊戲。玩家指揮移民飛船「方舟號」，剛抵達一顆地貌隨機生成的行星軌道，必須在反應爐燃料、推進劑與休眠中的人類耗盡之前，讓殖民地在地表自給自足。

![軌道視角](docs/screenshots/orbit.png)

| 飛船 | 基地 |
| --- | --- |
| ![飛船](docs/screenshots/ship.png) | ![基地](docs/screenshots/base.png) |

設計文件：[Orbital Pioneers 遊戲設計文件](https://claude.ai/artifact/EydebXFyUszVGRsACBV6hn)

## 執行

```bash
npm install
npm run dev          # 開發伺服器 http://localhost:5173
npm test             # 模擬核心的單元測試
npm run build        # 產生 dist/
npm run build:single # 產生 dist-single/index.html，單一檔案可直接用瀏覽器開啟
```

需要 Node.js 20 以上。

## 第一版內容

- **一顆星球**：寒冷乾燥的岩質行星「阿登 b」（半徑 3,900 km、0.43 g、1.2 kPa CO₂ 大氣、無磁場）。地形、隕石坑、極冠、冰層與礦藏由種子決定。
- **一個科技等級**：第一代核分裂方舟（核熱主引擎、甲烷液氧登陸艇、充氣式居住艙）。
- **三種任務配置**：休眠方舟、種子方舟（胚胎）、機械先遣（機器人）。
- **軌道**：克卜勒週期、Hohmann 轉移、平面變更（在下一個交點點火）、火箭方程式計算推進劑。軌道高度與傾角決定掃描範圍與解析度。
- **偵查**：軌道掃描只給有誤差的估計值；穿透式探測器與偵查隊取得地面真相（冰層深度、地基承載力、過氯酸鹽毒性）。未確認地面的登陸風險較高。
- **登陸與基地**：登陸艇的下降與返航在畫面上可見；建立前哨後，建築會在地表逐一搭建起來（施工時有鷹架）。
- **基地經濟**：電力（太陽能隨緯度、晝夜、沙塵暴變化；小型核分裂堆；軌道微波輸電）、人手、生命維持、輻射劑量、故障與修復、胚胎培育與成長。
- **軌道支援**：通訊中繼、微波輸電衛星、軌道反射鏡。
- **地球化**：溫室氣體工廠與反射鏡緩慢提高全球溫度，極冠 CO₂ 釋放形成正回饋。
- **環境研究**：地面人員累積研究點數，解鎖沙塵暴預警、過氯酸鹽處理等改良。
- **勝負**：地面人口 500 人且連續一個地球年自給自足即勝利；所有人類死亡即失敗。

## 操作

| 輸入 | 動作 |
| --- | --- |
| 左鍵拖曳 | 旋轉視角 |
| 滾輪 | 縮放 |
| 點一下星球 | 選取地區 |
| 雙擊星球 | 鏡頭飛到該地區 |
| 點飛船 | 鏡頭跟隨飛船 |
| `空白鍵` | 暫停／繼續 |
| `1`–`6` | 時間倍率 |
| `M` | 切換地圖模式 |
| `F` | 切換鏡頭焦點 |
| `Esc` | 取消選取 |

## 架構

```
src/
  data/            內容定義（純資料）
    types.ts       PlanetArchetype、TechTier、BuildingDef、CargoTypeDef、MissionProfile…
    planets/       星球原型（第一版：arden.ts）
    tech/          科技等級（第一版：tier1.ts）
    missions.ts    任務配置
    registry.ts    唯一的註冊點
  sim/             模擬核心，純 TypeScript，不依賴 three.js
    orbit.ts       軌道力學
    terrain.ts     種子地形與格子資料
    game.ts        遊戲狀態、指令與每步模擬
  render/          three.js 畫面（只讀取遊戲狀態）
  ui/              DOM 介面
tests/             Vitest 單元測試
```

模擬核心只認得「環境屬性」與「需求條件」，不認得特定星球或科技。

### 新增星球類型

1. 在 `src/data/planets/` 新增一個 `PlanetArchetype`（半徑、重力、大氣、溫度、輻射、地形參數、配色、`surface` 標籤）。
2. 在 `src/data/registry.ts` 的 `PLANETS` 登記。
3. 若需要新的地表行為（例如海洋），在 `SurfaceTag` 加標籤，並讓建築以 `envelope.surfaces` 宣告可用的地表。

### 新增科技等級

1. 在 `src/data/tech/` 新增一個 `TechTier`：飛船數值、登陸艇、建築、軌道設施、可製造產品。
2. 建築用 `envelope`（最大輻射、地表類型、最大坡度）宣告能承受的環境，核心會自動判斷能不能蓋。
3. 在 `TIERS` 登記，並在 `MissionProfile.tier` 指向它。

## 授權

尚未指定。

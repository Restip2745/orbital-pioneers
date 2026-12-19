# 暫用模型盤點

遊戲的 3D 畫面用 Three.js（`three@0.171`）。目前所有模型都是在 `src/render/models.ts` 和 `src/render/scene.ts` 裡用基本幾何體（圓柱、方塊、球、圓錐）程序化拼出來的，沒有外部美術檔。
要換成正式模型，最適合的格式是 **glTF 二進位（.glb）**：Three.js 有官方 `GLTFLoader`，材質會直接變成 `MeshStandardMaterial`，和現在的 PBR 材質一致。
放在 `src/models/` 用 `import url from '../models/x.glb?url'` 載入，`npm run build:single` 的單檔版本也會把它內嵌進去。

| 物件 | 程式位置 | 現況 | 在畫面上的大小 | 換模型的優先度 |
|---|---|---|---|---|
| 方舟本體（脊柱、指揮艙、旋轉居住環、燃料槽、反應爐、散熱翼、主引擎） | `models.ts` `buildShip()` | 已換成 `ark.glb` 的 `ArkHull` 與 `ArkRing`（原本的基本形狀留作備援） | 軌道視角的主角，約 400 m | **已完成** |
| 方舟模組（14 種：休眠艙、胚胎庫、農業、3D 列印、組裝、甲烷液氧槽、氫槽、反應爐燃料、貨艙、機庫、醫療、實驗室、屏蔽、衛星酬載） | `models.ts` `moduleMesh()` | 已換成 `ark.glb` 的 `Mod_<id>` 模組套件 | 掛在脊柱上，4 欄 × 4 環 | **已完成** |
| 登陸艇 | `models.ts` `buildLander()` | 已換成 `lander.glb`（舊的圓台＋圓錐留作讀取失敗時的備援） | 下降時近看約 25 m，也以 0.09 倍停靠在方舟上 | **已完成** |
| 引擎火焰 | `models.ts` `buildFlame()` | 加法混色圓錐 | 下降時 | 低，之後改用 shader 比較好 |
| 探測器 | `models.ts` `buildProbe()` | 已用 `orbital.glb` 的 `Probe` 製作：穿透式探測器（鎢鼻錐、儀器段、留在地表的後段與天線） | 約 3 m | **已完成** |
| 地面建築（24 種：前哨、居住艙、覆土屏蔽、太陽能、反應爐、整流天線、冰礦、大氣處理、溫室、Sabatier、礦場、化工、製造廠、登陸墊、中繼塔、人工子宮、溫室氣體工廠、深層鑽井、物流站、研究站、機器人廠、無塵室、重型發射場、質量投射器） | `models.ts` `buildBuilding()` | 已換成 `buildings.glb` 的 `B_<id>`（原本的基本形狀留作備援） | 基地視角，每格約 1 × 1 單位 | **已完成** |
| 施工鷹架 | `models.ts` `buildScaffold()` | 線框方塊 | 施工中 | 低 |
| 行星 | `planetMesh.ts`、`scene.ts` | 程序化地形高度＋貼圖、大氣、沙塵層 | 全畫面 | 不換，本來就是程序生成 |
| 星空、星雲、恆星 | `sky.ts` | 程序化點雲與 canvas 貼圖 | 背景 | 不換 |
| 偵查隊人員與勘測車 | `fieldTeam.ts`（新增） | 已用 `crew.glb` 製作：太空人與六輪勘測車，偵查期間在登陸點附近走動搜索 | 畫成實際大小的 4.5 倍，地面視角約 150 到 500 m 高可見 | **已完成** |
| 衛星（中繼、氣象、微波輸電、反射鏡）與軌道船塢 | `models.ts` `buildSatellite()` | 已用 `orbital.glb` 製作，船塢裡的新方舟依建造進度從引擎往前成形 | 一單位 30 m，船塢放大 3 倍 | **已完成** |
| 各星球專屬建築（塔利斯 c 冰殼 6 種、瑟蘭 d 甲烷海 4 種、洛溫 e／葛瑞文 f 的風力機與地熱電廠） | `models.ts` `buildBuilding()` | 已用 `worlds.glb` 製作；原本洛溫與葛瑞文的風力機、地熱電廠沒有模型，只顯示灰色方塊 | 基地視角 | **已完成** |
| 車隊、受困隊伍、發現物、基地標示 | `scene.ts` `makeMarker()` | SVG 圖示做的 sprite | 標籤 | 不換，屬於 UI |

## 登陸艇（已接進遊戲）

- 腳本：`tools/blender/lander.py`（Blender 5.3 無頭執行，完全可重現）
- 輸出：`src/models/lander.glb`（約 10,400 個三角形、288 KB、11 種材質）
- 預覽：`docs/models/lander_hero.png`、`lander_rear.png`、`lander_compare.png`（左邊是現在的暫用模型）
- 規格和 `buildLander()` 相同：腳底 y = 0、向上 +Y、高約 1 單位、窗戶朝 +Z，所以之後可以直接替換。

重新產生：

```
"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python tools/blender/lander.py
```

加 `-- --no-render` 只匯出 .glb，`-- --samples 48` 可加快預覽渲染。

## 偵查隊人員：太空人與勘測車

- 腳本：`tools/blender/crew.py`（共用工具在 `tools/blender/common.py`）
- 輸出：`src/models/crew.glb`（兩個網格 `Astronaut` 約 1,600 三角形、`Rover` 約 2,100 三角形，共 105 KB）
- 預覽：`docs/models/crew_closeup.png`、`crew_group.png`；遊戲內截圖 `crew_ingame_site.jpg`、`crew_ingame_close.jpg`
- 遊戲裡由 `src/render/fieldTeam.ts` 負責：健康隊員和運作中的機器人在調查中心附近走走停停搜索，受傷隊員留在登陸艇旁，故障機器人停在原地傾斜不動；沙塵暴、提前召回或停留期滿時全員回到登陸艇旁。地面視角幾乎是正上方往下看，所以每個人物都加了一道順著太陽方向的假影子，讓人看得出是站著的小人。

## 方舟本體與模組套件

- 腳本：`tools/blender/ark.py`
- 輸出：`src/models/ark.glb`（664 KB）：`ArkHull` 約 10,800 三角形（桁架脊柱、指揮艙與對接口、備用太陽翼、天線、居住環軸承、登陸艇對接架、模組導軌、4 個氫燃料槽、散熱翼、陰影屏蔽、反應爐、主引擎）、`ArkRing` 約 3,500 三角形（24 節加壓段、窗帶、輪轂與升降輻條，遊戲裡會旋轉），以及 14 個 `Mod_<id>` 模組，各 150 到 500 三角形。
- 規格和原本的 `buildShip()` / `moduleMesh()` 相同：機頭朝 +Z、約 1 單位長、居住環在 z = 0.33；模組長軸沿 Z，長度 = 槽數 × 0.1 − 0.012，外側朝 +X。
- 預覽：`ark_hero.png`、`ark_rear.png`、`ark_modules.png`；遊戲內截圖 `ark_ingame.jpg`。

## 地面建築套件、連通道路與工地

- 腳本：`tools/blender/buildings.py`
- 輸出：`src/models/buildings.glb`（約 940 KB）：24 個 `B_<id>` 建築，每個 750 到 1,700 三角形，佔地在 ±0.5 內（1 單位約 60 m），地面在 y = 0；另有工地用的塔吊 `CraneMast` 和可旋轉的 `CraneJib`。
- 連通（`src/render/baseSite.ts` `buildLinks()`）：每棟建築連到最靠近基地中心的鄰居，形成樹狀路網，不會有重複的路。開工就先鋪路，兩端都蓋好後再接上架高的管線（水和燃料，以及金色熱迴路）；兩端都是加壓建築時，再加一條有燈的白色加壓走道。
- 工地（`ConstructionSite`）：前 10% 進度只有地基和角樁，之後建築本體依進度由下往上長出來（用裁切平面切在目前高度），外面罩著鷹架框；塔吊會轉動，兩台工程車繞著工地跑。完工後工地設施自動撤掉。
- 預覽：`buildings_sheet.png`、`buildings_closeup.png`；遊戲內截圖 `buildings_ingame.jpg`（有 4 處工地，進度分別為 15%、35%、55% 和 70%）。

## 衛星、軌道船塢與探測器

- 腳本：`tools/blender/orbital.py`
- 輸出：`src/models/orbital.glb`（約 1 MB）：`Sat_relay`（展開式網狀反射天線、兩片太陽翼、前後星間鏈路天線）、`Sat_weathersat`（朝下的成像望遠鏡、探空儀、單片長太陽翼與配平帆）、`Sat_powersat`（朝下的 8 × 8 相位陣列發射面、朝上接收方舟電力的整流天線、散熱翼）、`Sat_mirror`（約 100 m 的薄膜反射鏡，16 片略呈拋物面的扇形膜、徑向撐桿與邊環）、`Sat_shipyard`（6 單位長的桁架船塢、兩座加壓工作艙、機械臂、太陽翼與散熱板）、`Sat_shipyard_hull`（建造中的下一艘方舟）、`Probe`。
- 規格和原本的 `buildSatellite()` 相同：+Z 朝飛行方向、+Y 朝外（天線朝 -Y 對準地面），約 1 單位寬；探測器鼻錐在 y = 0、尾端朝上，長約 1 單位。
- 船塢：`setYardProgress()` 用一個裁切平面把新方舟從引擎端往前顯示，進度就是 `yardProgress()`。聚焦船塢時鏡頭會拉遠到能看到整座船塢。
- 預覽：`orbital_relay.png`、`orbital_weathersat.png`、`orbital_powersat.png`、`orbital_mirror.png`、`orbital_shipyard.png`、`orbital_probe.png`。

## 各星球專屬建築

- 腳本：`tools/blender/worlds.py`（沿用 `buildings.py` 的材質與小工具）
- 輸出：`src/models/worlds.glb`（約 880 KB）：
  - 塔利斯 c（`I_`）：`berm`（燒結冰磚砌成的半地下居住艙）、`thermal`（溫差熱機：保溫熱管、史特靈機組、散熱翼）、`borehole`（熔冰鑽探井架、纜車捲筒、熱水站、鹵水池）、`seawater`（蒸發鹽田、沉澱槽、小型精煉塔）、`pad`（冰面上鋪隔熱鋼板的降落場）、`sabatier`（電解堆與氫、氧低溫球槽）
  - 瑟蘭 d（`T_`）：`hydro`（冰磚堰與水輪機房）、`wind` + `T_wind_rotor`（大葉片慢速風機）、`floater`（雙浮筒浮動平台）、`seabuoy`（附同位素電池的柱狀浮標）
  - 洛溫 e、葛瑞文 f：`B_wind` + `B_wind_rotor`（風力機）、`B_geothermal`（井口、分離器、雙循環機房、氣冷凝結器）
- 風機的轉子是獨立模型，遊戲裡掛在輪轂上轉動；鑽探井與地熱電廠的蒸汽在程式裡加。
- 預覽：`worlds_sheet.png`。

### 在雲端重新產生（不需要 Blender 安裝檔）

PyPI 上的 `bpy` 就是 Blender 5.3 的 Python 模組，可以直接跑這些腳本（沒有 GPU 時用 Cycles CPU 算預覽）：

```
python3.13 -m venv .bpy && .bpy/bin/pip install bpy==5.3.1
.bpy/bin/python tools/blender/orbital.py -- --samples 48
.bpy/bin/python tools/blender/worlds.py -- --samples 48
```

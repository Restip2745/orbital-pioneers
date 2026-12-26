# 3D 模型盤點

遊戲的 3D 畫面用 Three.js（`three@0.171`）。模型全部由 `tools/blender/*.py` 在 Blender 5.3 產生，輸出成 `src/models/*.glb.gz`；`models.ts` 裡的基本幾何體只在檔案讀取失敗時備援。

## 材質、檔案格式與載入

- **表面種類**：`src/models/surfaces.json` 把每個 Blender 材質歸到七種表面（漆面 hull、縫製隔熱毯 quilt、金屬 metal、顆粒 grain、金箔 foil、太陽能板 solar、散熱板 radiator）。每種只有一組可重複的 512 px 貼圖（顏色、法線、粗糙度），由 `tools/blender/textures.py` 產生，全部約 374 KB。
- **共用外觀（NASA-punk）**：`tools/blender/livery.py` 是全部模型的配色與塗裝來源：平整的白色外殼板與深色接縫、橘色識別帶、黃色扶手、縫製隔熱毯，以及自製筆畫字型的噴字（`stencil()`）。要改整體風格先改這裡，再重跑各腳本。
- **頂點顏色**：各零件自己的顏色、環境遮蔽和塵土都烘焙在頂點顏色裡，所以同一種表面的零件能合併成一次繪製，材質名稱是 `<種類>_paint` 或 `<種類>_bare`。程式不要用舊的材質名稱（例如 `Hull`）去找零件。
- **檔案**：`common.py` 的 `export_glb()` 寫 16 位元座標（`KHR_mesh_quantization`）再 gzip；`src/render/assets.ts` 解壓並還原座標，`src/render/surfaces.ts` 套貼圖和反射環境。夜間反射光會跟著行星陰影變暗（`nightLights.ts`）。
- **畫質**：「低」畫質會關掉法線和粗糙度貼圖。
- 腳本輸出 PNG 預覽，收進這個資料夾時轉成 JPG。

| 物件 | 程式位置 | 現況 | 在畫面上的大小 | 換模型的優先度 |
|---|---|---|---|---|
| 方舟本體（脊柱、指揮艙、旋轉居住環、燃料槽、反應爐、散熱翼、主引擎） | `models.ts` `buildShip()` | 已換成 `ark.glb.gz` 的 `ArkHull` 與 `ArkRing`（原本的基本形狀留作備援） | 軌道視角的主角，約 400 m | **已完成** |
| 方舟模組（14 種：休眠艙、胚胎庫、農業、3D 列印、組裝、甲烷液氧槽、氫槽、反應爐燃料、貨艙、機庫、醫療、實驗室、屏蔽、衛星酬載） | `models.ts` `moduleMesh()` | 已換成 `ark.glb.gz` 的 `Mod_<id>` 模組套件 | 掛在脊柱上，4 欄 × 4 環 | **已完成** |
| 登陸艇 | `models.ts` `buildLander()` | 已換成 `lander.glb.gz`（舊的圓台＋圓錐留作讀取失敗時的備援） | 下降時近看約 25 m，也以 0.09 倍停靠在方舟上 | **已完成** |
| 引擎火焰 | `models.ts` `buildFlame()` | 加法混色圓錐 | 下降時 | 低，之後改用 shader 比較好 |
| 探測器 | `models.ts` `buildProbe()` | 已用 `orbital.glb.gz` 的 `Probe` 製作：穿透式探測器（鎢鼻錐、儀器段、留在地表的後段與天線） | 約 3 m | **已完成** |
| 生活工坊 | `models.ts` `buildBuildingBase()` | 借用研究站 `B_lab`，外面加幾個貨櫃 | 基地視角 | 低，可做專屬模型 |
| 再生燃料電池站（米倫 g） | `models.ts` `buildBuildingProcedural()` 的 `fuelcell` | 程式拼的基本形狀 | 基地視角 | 低，可做專屬模型 |
| 地面建築（24 種：前哨、居住艙、覆土屏蔽、太陽能、反應爐、整流天線、冰礦、大氣處理、溫室、Sabatier、礦場、化工、製造廠、登陸墊、中繼塔、人工子宮、溫室氣體工廠、深層鑽井、物流站、研究站、機器人廠、無塵室、重型發射場、質量投射器） | `models.ts` `buildBuilding()` | 已換成 `buildings.glb.gz` 的 `B_<id>`（原本的基本形狀留作備援） | 基地視角，每格約 1 × 1 單位 | **已完成** |
| 施工鷹架 | `baseSite.ts` `ConstructionSite` | 已用 `buildings.glb.gz` 的 `Scaffold` 製作，依建築高度縮放 | 施工中 | **已完成** |
| 行星 | `planetMesh.ts`、`scene.ts` | 程序化地形高度＋貼圖、大氣、沙塵層 | 全畫面 | 不換，本來就是程序生成 |
| 星空、星雲、恆星 | `sky.ts` | 程序化點雲與 canvas 貼圖 | 背景 | 不換 |
| 偵查隊人員、機器人與工程車 | `fieldTeam.ts`（新增） | 已用 `crew.glb.gz` 製作：太空人、人形機器人（有骨骼動作）與六輪車，偵查期間隊員在登陸點附近走動搜索 | 畫成實際大小的 4.5 倍，地面視角約 150 到 500 m 高可見 | **已完成** |
| 腹地運輸車與貨運無人機 | `haulTraffic.ts` | 已用 `vehicles.glb.gz` 製作（`tools/blender/vehicles.py`）：六輪無人運輸車、水槽／礦斗／貨箱三種貨物，以及飛往甲烷海平台的八旋翼貨機 | 畫成實際大小的 2.4 倍，基地視角 | **已完成** |
| 衛星（中繼、氣象、太空望遠鏡、微波輸電、反射鏡）與軌道船塢 | `models.ts` `buildSatellite()` | 已用 `orbital.glb.gz` 製作，船塢裡的新方舟依建造進度從引擎往前成形 | 一單位 30 m，船塢放大 3 倍 | **已完成** |
| 各星球專屬建築（塔利斯 c 冰殼 6 種、瑟蘭 d 甲烷海 4 種、洛溫 e／葛瑞文 f 的風力機與地熱電廠） | `models.ts` `buildBuilding()` | 已用 `worlds.glb.gz` 製作；原本洛溫與葛瑞文的風力機、地熱電廠沒有模型，只顯示灰色方塊 | 基地視角 | **已完成** |
| 奈琳 h 的海上設施（共用甲板 2 種、起降甲板、儲備甲板、溫差電廠、沉鐵廠、煉鎂廠、藻類養殖艙、熱泉採礦平台、水下居住艙入口） | `models.ts` `oceanModel()` | 已用 `ocean.glb.gz` 製作（`tools/blender/ocean.py`，約 0.6 MB）；水面以下的立柱在 `seaPlatform.ts` | 基地視角 | **已完成** |
| 車隊、受困隊伍、發現物、基地標示 | `scene.ts` `makeMarker()` | SVG 圖示做的 sprite | 標籤 | 不換，屬於 UI |

## 登陸艇（已接進遊戲）

- 腳本：`tools/blender/lander.py`（Blender 5.3 無頭執行，完全可重現）
- 輸出：`src/models/lander.glb.gz`（約 26,000 個三角形、330 KB）
- 預覽：`lander_hero.jpg`、`lander_rear.jpg`；遊戲內截圖 `lander_ingame.jpg`
- 規格和 `buildLander()` 相同：腳底 y = 0、向上 +Y、高約 1 單位、窗戶朝 +Z，新版可以直接替換。

重新產生：

```
"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python tools/blender/lander.py
```

加 `-- --no-render` 只匯出 .glb，`-- --samples 48` 可加快預覽渲染。

## 太空人、機器人與六輪車

- 腳本：`tools/blender/crew.py`（造型）、`tools/blender/rig.py`（骨骼與動作）
- 輸出：`src/models/crew.glb.gz`（約 730 KB）：`Astronaut` 約 19,200 三角形、`Robot` 約 19,700、`Rover` 約 15,800。單位是公尺，腳底 y = 0，面向 +Z。
- **骨骼**：太空人和機器人共用同一套，節點名稱是 `<模型>_<骨頭>`：`Hips`、`Chest`、`Head`，以及左右（`_L`、`_R`）的 `UpperArm`、`Forearm`、`Hand`、`Thigh`、`Shin`、`Foot`。要讓人物拿東西，就掛在 `Astronaut_Hand_R` 這類節點下。
- **動作**（原地播放，名稱 `<模型>_<動作>`，用 `modelClip(模型, 動作)` 取得）：

| 動作 | 太空人 | 機器人 | 說明 |
|---|---|---|---|
| `Idle` | 4.8 秒循環 | 6 秒循環 | 呼吸、重心移動 |
| `Walk` | 1 秒循環 | 1 秒循環 | 對應每秒 1.2 公尺 |
| `Run` | 0.66 秒循環 | | 對應每秒 2.6 公尺 |
| `Point` | 2 秒，播一次 | | 指向遠方後回到待機 |
| `Talk` | 4 秒循環 | | 邊說邊比手勢 |
| `Kneel` | 2.5 秒，停在最後一格 | | 單膝跪下檢查地面 |
| `Weld` | 3 秒循環 | | 雙手持工具，手部細微抖動 |
| `Scan` | | 6 秒循環 | 頭部左右掃描 |
| `Work` | | 3.6 秒循環 | 彎腰搬起、放下 |

- 人物一定要用 `cloneModel()` 複製：骨骼矩陣在那裡改成相對於人物自己計算，否則行星尺度下單精度不夠，人物會抖動。
- 預覽：`crew_closeup.jpg`、`crew_robot.jpg`、`crew_motions.jpg`；遊戲內截圖 `crew_ingame_close.jpg`。
- 太空人與機器人是開場精細模型（`public/hero/suit.glb.gz`、`robot.glb.gz`）的簡化版，由 `tools/blender/hero_lite.py` 減面、擺成待機姿勢並換到 15 根骨頭：要改外觀先改開場模型，再重跑 `crew.py`。
- 遊戲裡由 `src/render/fieldTeam.ts` 負責：健康隊員和運作中的機器人在調查中心附近走走停停，步伐和走過的距離一致，停下時跪地檢查、掃描或搬運；受傷隊員留在登陸艇旁，故障機器人倒在原地；沙塵暴、提前召回或停留期滿時全員回到登陸艇旁。動作跟著遊戲時鐘，暫停就停住。

## 方舟本體與模組套件

- 腳本：`tools/blender/ark.py`
- 輸出：`src/models/ark.glb.gz`（約 960 KB）：`ArkHull`（桁架脊柱、指揮艙與對接口、備用太陽翼、天線、居住環軸承、登陸艇對接架、模組導軌、4 個氫燃料槽、散熱翼、陰影屏蔽、反應爐、主引擎）、`ArkRing`（24 節加壓段、窗帶、輪轂與升降輻條，遊戲裡會旋轉），以及 14 個 `Mod_<id>` 模組。著陸後用的 `ArkLeg`、`ArkFoot`、`ArkGantry`、`ArkAirlock` 也在這個檔案（`arkLanded.ts`）。
- 規格和原本的 `buildShip()` / `moduleMesh()` 相同：機頭朝 +Z、約 1 單位長、居住環在 z = 0.33；模組長軸沿 Z，長度 = 槽數 × 0.1 − 0.012，外側朝 +X。
- 預覽：`ark_hero.jpg`、`ark_rear.jpg`、`ark_modules.jpg`；遊戲內截圖 `ark_ingame.jpg`。

## 地面建築套件、連通道路與工地

- 腳本：`tools/blender/buildings.py`
- 輸出：`src/models/buildings.glb.gz`（約 2.6 MB）：24 個 `B_<id>` 建築，佔地在 ±0.5 內（1 單位約 60 m），地面在 y = 0；另有工地用的塔吊 `CraneMast` 和可旋轉的 `CraneJib`。
- 連通（`src/render/baseSite.ts` `buildLinks()`）：每棟建築連到最靠近基地中心的鄰居，形成樹狀路網，不會有重複的路。開工就先鋪路，兩端都蓋好後再接上架高的管線（水和燃料，以及金色熱迴路）；兩端都是加壓建築時，再加一條有燈的白色加壓走道。
- 工地（`ConstructionSite`）：前 10% 進度只有地基和角樁，之後建築本體依進度由下往上長出來（用裁切平面切在目前高度），外面搭著鷹架；塔吊會轉動，兩台工程車繞著工地跑。完工後工地設施自動撤掉。
- 預覽：`buildings_sheet.jpg`、`buildings_closeup.jpg`；遊戲內截圖 `buildings_ingame.jpg`。

## 衛星、軌道船塢與探測器

- 腳本：`tools/blender/orbital.py`
- 輸出：`src/models/orbital.glb.gz`（約 1 MB）：`Sat_relay`（展開式網狀反射天線、兩片太陽翼、前後星間鏈路天線）、`Sat_weathersat`（朝下的成像望遠鏡、探空儀、單片長太陽翼與配平帆）、`Sat_powersat`（朝下的 8 × 8 相位陣列發射面、朝上接收方舟電力的整流天線、散熱翼）、`Sat_mirror`（約 100 m 的薄膜反射鏡，16 片略呈拋物面的扇形膜、徑向撐桿與邊環）、`Sat_shipyard`（6 單位長的桁架船塢、兩座加壓工作艙、機械臂、太陽翼與散熱板）、`Sat_shipyard_hull`（建造中的下一艘方舟）、`Probe`。
- 規格和原本的 `buildSatellite()` 相同：+Z 朝飛行方向、+Y 朝外（天線朝 -Y 對準地面），約 1 單位寬；探測器鼻錐在 y = 0、尾端朝上，長約 1 單位。
- 船塢：`setYardProgress()` 用一個裁切平面把新方舟從引擎端往前顯示，進度就是 `yardProgress()`。聚焦船塢時鏡頭會拉遠到能看到整座船塢。
- 預覽：`orbital_relay.jpg`、`orbital_weathersat.jpg`、`orbital_powersat.jpg`、`orbital_mirror.jpg`、`orbital_shipyard.jpg`、`orbital_probe.jpg`。

## 各星球專屬建築

- 腳本：`tools/blender/worlds.py`（沿用 `buildings.py` 的材質與小工具）
- 輸出：`src/models/worlds.glb.gz`（約 1 MB）：
  - 塔利斯 c（`I_`）：`berm`（燒結冰磚砌成的半地下居住艙）、`thermal`（溫差熱機：保溫熱管、史特靈機組、散熱翼）、`borehole`（熔冰鑽探井架、纜車捲筒、熱水站、鹵水池）、`seawater`（蒸發鹽田、沉澱槽、小型精煉塔）、`pad`（冰面上鋪隔熱鋼板的降落場）、`sabatier`（電解堆與氫、氧低溫球槽）
  - 瑟蘭 d（`T_`）：`hydro`（冰磚堰與水輪機房）、`wind` + `T_wind_rotor`（大葉片慢速風機）、`floater`（雙浮筒浮動平台）、`seabuoy`（附同位素電池的柱狀浮標）
  - 洛溫 e、葛瑞文 f：`B_wind` + `B_wind_rotor`（風力機）、`B_geothermal`（井口、分離器、雙循環機房、氣冷凝結器）
- 風機的轉子是獨立模型，遊戲裡掛在輪轂上轉動；鑽探井與地熱電廠的蒸汽在程式裡加。
- 預覽：`worlds_sheet.jpg`。

### 在雲端重新產生（不需要 Blender 安裝檔）

PyPI 上的 `bpy` 就是 Blender 5.3 的 Python 模組，可以直接跑這些腳本（沒有 GPU 時用 Cycles CPU 算預覽）：

```
python3.13 -m venv .bpy && .bpy/bin/pip install bpy==5.3.1
.bpy/bin/python tools/blender/orbital.py -- --samples 48
.bpy/bin/python tools/blender/worlds.py -- --samples 48
```

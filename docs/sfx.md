# 音效

音效由 `scripts/sfx/` 的程式離線算出，存成 `public/sfx/<名稱>-<版本>.mp3`，遊戲裡由 `src/audio/sfx.ts` 播放。沒有使用任何外部錄音或素材，沒有授權問題。環境音（`src/audio/ambientBeds.ts`）仍在遊戲裡即時產生。

介面音效採用「全息玻璃」（`UI_B`），Jeff 於 2026-12-24 選定。

## 重新產生

```sh
pip install numpy scipy        # 另需 ffmpeg
python3 scripts/sfx/make.py public/sfx            # 全部
python3 scripts/sfx/make.py public/sfx click tab  # 只做幾個
python3 scripts/sfx/make.py /tmp/a ui=a click     # 沒採用的另一套介面音效（艦橋控制台）
```

- `kit.py`：工具，包括敲擊物體的共振、隨時間變化的噪音、暖色音、馬達、模擬空間（控制台、艦橋、機庫、戶外、殘響板）、飽和、響度與限幅。
- `recipes.py`：每個音效的配方；檔尾的表列出每個音效有幾個版本，以及響度。
- `make.py`：輸出 MP3。

## 規則

- 有音高的音效只用 D、E、G、A，因為六首階段配樂都在 D 大調或小調。
- 響度在製作時就定好（取最響的 400 毫秒，LUFS）：滑過 −41、按鍵 −30、確認 −22、通知 −20 左右、警報與引擎 −17。遊戲裡不再個別調音量。
- 最常聽到的音效有 2–4 個版本，不會連續播同一個。
- 新增音效：在 `recipes.py` 加配方並列進表，跑 `make.py`，再到 `src/audio/sfx.ts` 的 `SOUNDS` 登記版本數與間隔。`tests/sfx.test.ts` 會檢查檔案是否齊全。
- `arkLanding` 的觸地點固定在 4.9 秒，降落動畫依此對時。`arkSplash`（落海）相同，之後 7.1 秒平台展開、12 到 18 秒升起。

# 背景音樂

遊戲中的背景音樂依殖民地達成的里程碑分成六個階段，每段一首純器樂循環（不含人聲或歌詞）。
主選單仍播放〈Under a New Sun〉。

| 階段 | 進入條件（任一里程碑） | 曲目（Gemini 命名） | 檔案 |
|---|---|---|---|
| 軌道測繪 | 開局 | Uncharted Orbit | `public/music/stage1-survey.mp3` |
| 第一座前哨 | 第一座前哨 | First Light on Krios | `public/music/stage2-outpost.mp3` |
| 家園 | 第一個自給哨站／星球上的第一個孩子／第一座殖民鎮 | The Quiet Table | `public/music/stage3-homestead.mp3` |
| 自立 | 地面電子自主／殖民地自立 | The Geometry of Home | `public/music/stage4-standing.mp3` |
| 軌道船塢 | 軌道船塢 | Cold Iron Anchor | `public/music/stage5-shipyard.mp3` |
| 第二艘方舟 | 第二艘方舟 | Where the Ark Remains | `public/music/stage6-ark2.mp3` |

「方舟落地」不換曲。第二代方舟抵達新星球時里程碑重新計算，音樂回到「軌道測繪」。

## 播放方式

- `src/audio/music.ts` 用 Web Audio 播放：取樣精準的循環（`<audio loop>` 每圈會有空隙）。
- 換階段時等到目前曲子的下一條小節線（10 秒內有 4 小節樂句邊界就等樂句），再做 6 秒等功率交叉淡入。
- 手機：第一次點擊或按鍵才啟動音訊；分頁隱藏時暫停；只保留正在播與正在淡入的兩首解碼資料；iOS 設 `audioSession.type = 'playback'`，靜音開關打開也照常播放（與選單音樂一致）。
- 遊戲中開選單時遊戲音樂淡出、選單音樂淡入，返回遊戲時反過來。

## 生成方式

Gemini「創作音樂」，長度「標準」（約 3 分鐘），人聲選「純音樂」。每首提示詞的共同部分：

> Instrumental only, no vocals, no lyrics. … same sonic palette as the previous tracks (warm analog synth pads, felt piano, strings, D key) … steady even dynamics with no big climax, no fade-in or fade-out, suitable for seamless looping under gameplay.

各階段的描述：

1. **Orbital Survey**：ark orbiting an unknown alien planet, scanning before anyone lands; sparse ambient electronic, analog pads, slow pulsing arpeggio, distant piano; D minor, 72 BPM.
2. **First Outpost**：first habitat module on the surface; fragile, hopeful; felt piano melody, soft strings, light electronic pulse, hand percussion; D major/dorian, 80 BPM.
3. **Homestead**：settlement grows, first children born; warm, tender; fingerpicked acoustic guitar, cello, mallets, brushed percussion; D major, 84 BPM.
4. **Standing on Our Own**：own electronics, self-sufficient; confident, industrious; sequenced synth bass, arpeggios, string ostinato, sparing horn; D major, 92 BPM.
5. **Orbital Shipyard**：orbital shipyard, keel of the second ark; vast, patient engineering; low strings, airy pads, metallic pulse, sub bass, minimalist arpeggios; D minor, 76 BPM.
6. **The Second Ark**：second ark complete, ready for the next star; majestic, bittersweet; gentle orchestra with pads, restrained string melody, soft timpani, arpeggio echoing the survey theme; D major, 72 BPM.

## 切成循環

```
python3 scripts/music-loops.py 原始.mp3 public/music/stageN-xxx.mp3 --bpm 72
```

腳本自動找整數小節長、首尾最相似的段落（略過前 10 秒與最後 12 秒），把接縫的最後 1.5 秒烘成交叉淡入，前後各補 0.5 秒循環本身的音訊（容忍 MP3 解碼器的頭尾填充），統一音量後壓成 96 kbps MP3，並印出要填進 `src/audio/stages.ts` 的 `loopStart`、`loopEnd`、`bpm`。

# 改动计划

## 1. 波特率默认 921600
- `src/components/ConnectionBar.tsx`：把组件内 `baud` 的初始 `useState` 值从当前的 115200 改为 `921600`（数组里已经有该选项，无需扩列表）。

## 2. Gains & Mutes 初始值改为图示（全部 127）
- `src/components/GainsMutesPanel.tsx`：
  - 把常量 `GAIN_DEFAULT` 从 `100` 改为 `127`。
  - 这样新装/未存过 `xmos.gainsMutes.v1` 的用户，11 个 gain 滑块默认全 127；mute 仍默认 false。
  - 已经存过本地状态的旧用户会保留旧值；不主动清缓存。

## 3. Tile 标签上下顺序互换（预设栏）
现象：图 2 中上面那条写着 "TILE 1 PRESETS" 实际操作的是 Tile 0（Signal Chain），下面那条同理。

- `src/routes/index.tsx`：把页面里两个 `<PresetBar>` 的渲染顺序交换 —— 上面渲染 `scope="tile0"`（Signal Chain），下面渲染 `scope="tile1"`（Master Bus）。不动 `PresetBar` 内部 scope→label 的映射，保证 scope 和真实数据一致，本地已有的 `xmos.presets.tile0.v1` / `xmos.presets.tile1.v1` 不会错位。

## 4. 预设脚本内嵌"软静音"包裹
理解确认：脚本会被下位机存储并回放，所以**首尾两条静音/恢复指令必须写进导出的 JSON / 下发序列里**，而不是在前端 Load 时临时加。

约定（按你给的对应关系）：
- Tile 0 预设 → 用 `gain_in_1` 包裹
- Tile 1 预设 → 用 `gain_in_2` 包裹
- "恢复值" 用 Gains&Mutes 面板当前对应的滑块值（不是硬编码 127）。

实现位置：`src/components/PresetBar.tsx`

a) 给 `Tile1Preset` 和 `Tile0Preset` 增加可选字段：
```
muteIntro?:   { cmd: string }   // 例: cmd_xmos_set_gain_ctrl gain_in_1 0
muteOutro?:   { cmd: string }   // 例: cmd_xmos_set_gain_ctrl gain_in_1 127
```
（用现成的 `cmdSetGain` 生成字符串，避免重复字面量。）

b) `PresetBar` 新增可选 prop：
```
getMuteWrap?: (scope) => { introCmd: string; outroCmd: string }
```
由 `routes/index.tsx` 注入：从 GainsMutesPanel 当前 state（提升到 index 层或读 `localStorage` 的 `xmos.gainsMutes.v1`）取 `gain_in_1` / `gain_in_2` 的当前值作为 outro 恢复值；intro 固定为 0。

c) `handleSave` 里构造 preset 时填入 `muteIntro` / `muteOutro`。
d) 导出 JSON（单条 & bundle）时这两个字段会自然带上，下位机读脚本时按"首条 intro → 各参数 → 末条 outro"顺序回放。
e) Load（前端切换预设给设备发命令）时同样**先发 intro → 发参数 → 发 outro**，让前端体验与下位机一致。

> 不改前端目前 Load 的"参数下发"逻辑本身，只是在它前后各加一条 gain 命令。

## 5. 顺带修复构建报错（与本次需求耦合）
当前构建因为 `src/styles.css` 顶部 `@import url('https://fonts.googleapis.com/...')` 被 Lightning CSS 当本地路径解析而失败。按平台规则，远程字体必须走 `<link>` 而不是 CSS @import：
- 删除 `src/styles.css` 顶部那行远程 `@import`。
- 在 `src/routes/__root.tsx` 的 `head()` 里加上对应的 `<link rel="preconnect">` + `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?...">`。

不修这条整个项目 `bun run electron:pack:win` 也会失败，所以必须一起处理。

## 交付
按既定流程：所有改动打包成 `/mnt/documents/xmos-param-source.zip`，附变更文件清单。本地步骤仍是：
```
bun install
bun run electron:pack:win     # 或 :mac
```
（本项目不需要 ASIO rebuild。）

## 涉及文件
- `src/components/ConnectionBar.tsx`（默认波特率）
- `src/components/GainsMutesPanel.tsx`（默认值 127）
- `src/components/PresetBar.tsx`（muteIntro/muteOutro 写入 & 下发）
- `src/routes/index.tsx`（PresetBar 上下顺序互换；注入 getMuteWrap）
- `src/styles.css` + `src/routes/__root.tsx`（修构建报错）

# 修复：切换预设时残留上一条预设的 AMP / CAB 模型

## 现象与原因（已在源码中确认）

`src/routes/index.tsx` 的 `applyTile1Preset` 目前是**合并**而不是**替换**状态：

- `paramValues` 用 `{ ...paramValuesRef.current, ...preset.paramValues }` 合并，上一条预设里那个 AMP/CAB 页面的 ON/OFF 旋钮（0=ON）**没有被复位为 255=OFF**，所以 UI 上同一类里出现两个"开着"的模型。
- `activeModel` 同样是 `{ ...activeModelRef.current, ...preset.activeModel }`，旧类目的选择残留。
- 手动先按 Clear Tile 0 之所以正确，是因为它把该 tile 所有页面的参数重置成了默认值。

设备侧其实没问题（回放脚本会重下 `slot_algo_select`），错的是 UI 面板状态。

`applyTile0Preset`（总线）也有同样的合并问题：未启用槽位的参数会保留上一条预设的值。

## 改动（只改 `src/routes/index.tsx`）

1. 新增 `resetTilePages(tile)` 纯函数：返回该 tile 所有页面参数=默认值的 map（复用 `ALL_PAGES` + `knobs[].initial`，与 `handleClearTile1` 一致）。
2. `applyTile1Preset` 开头改为"先清后写"：
   - `base = 现有 paramValues` 中把所有 `tile === CHAIN_TILE` 的页面重置为默认（默认里 ON/OFF 旋钮即 OFF）；
   - 再叠加 `preset.paramValues`；
   - `activeModel` 改为 `{ ...preset.activeModel }` **完全替换**（不再继承旧值），`tile1Order` 已经是替换语义，保持不变。
3. `applyTile0Preset` 同样：先把 `tile === BUS_TILE` 的页面重置默认，再叠加 `preset.paramValues`。
4. 不改串口发码顺序、不改导入/导出 JSON 格式、不改固件协议。

结果：切换预设 = 隐式 Clear + 载入，AMP/CAB/DIST 每类只会亮一个。

## 交付

改动打包为 `/mnt/documents/xmos-param-source.zip`，附文件列表；本地：

```
bun install
bun run electron:pack:win
```

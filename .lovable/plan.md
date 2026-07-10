## 关于 uint8 → hex

嵌入式说的“uint8，每位1字节”就是每个参数 1 个字节，取值 0–255。前端 JS 内部一直就是 0–255 的整数（旋钮/开关 raw 值），**不需要再做任何数值换算**，只需按字节格式化为 **2 位大写 hex**（`0x00–0xFF`）即可，已经在导出脚本里做了：

```ts
const hex8 = (n: number) => (n & 0xff).toString(16).toUpperCase().padStart(2, "0");
```

导入侧 `parseInt(token, 16)` 反向还原。没有 endian / 缩放 / 归一化的问题——固件收到的字节值就是 UI 面板上的 raw 值。

（注：**只有** slot 索引在 hex 里也占 1 字节。目前 5 槽 / 3 槽都在 0x00–0x04 之内，未来即使扩展也不会超过 0xFF，所以“整行都是 uint8 字节”的语义保持不变。）

---

## JSON 的“再简化”——移除 tile 编号

按你的最新约定，导出 / 导入的最小 JSON 只保留 `name` + `commands`，`commands` 每一行就是一个槽位的字节序列，**没有 tile 编号**（tile 由文件名前缀 / 导入时所在的 PresetBar scope 隐含）：

```json
{
  "preset": {
    "name": "大混响",
    "commands": [
      "00 14 AA 3A 80 00 FF 4B 64 60 80",
      "01 00",
      "02 00"
    ]
  }
}
```

- 行数固定 = 该 tile 槽位数（UI Tile 0 / 硬件 tile 0 = 5 行；UI Tile 1 / 硬件 tile 1 = 3 行）。
- 每行字节顺序：`slot | algo_id | param0 param1 ...`。
- `algo_id = 0x00` 表示空槽，行结束，不跟参数。
- 不再包含 mute wrap、`slot_enable`、`slot_algo_select`——由固件自动处理。

这套导出格式当前源码里已经实现（`buildHexCommands` / `parseHexCommands`）。**要调整的只是导入端**：现在导入只把 `commands` 转成本机回放脚本，UI 面板不同步；下面把导入侧补齐，让 UI 也复原。

---

## 改动范围（只改 `src/components/PresetBar.tsx`，无固件 / 无其他文件）

### 1. 新增反查表（模块顶层，一次构建）

```ts
// 硬件 algoId → 对应 EffectPage id（按 scope 拆两张表）
const CHAIN_ALGO_TO_PAGE: Record<number, string>   // tile:0 页
const BUS_SLOT_TO_PAGE:   Record<number, string>   // slot 0..2 → comp_t0/eq_t0/reverb_t0
```

由 `EFFECT_PAGES` + `TILE0_SLOT_PAGES` + `BUS_SLOT_ALGOIDS` + `categoryForPage` 生成。

### 2. `parseHexCommands` 之后再增补 UI 还原

新增 `rebuildPresetFromHex(name, scope, algoPerSlot, paramsPerSlot)`：

- **scope = "tile0"（Bus，3 槽固定）**
  - `tile0Slots[i] = algoPerSlot[i] !== 0`
  - `paramValues[BUS_SLOT_TO_PAGE[i]] = paramsPerSlot[i]`（长度需与该 page.knobs 一致，不匹配则用默认值补齐并 toast 提示）
  - 返回 `Tile0Preset { name, savedAt, tile0Slots, paramValues, commands }`
- **scope = "tile1"（Chain，5 槽自由）**
  - 逐槽：`pageId = CHAIN_ALGO_TO_PAGE[algoPerSlot[i]]`
    - `catId = categoryForPage(pageId)` → push 到 `tile1Order`
    - `EXCLUSIVE_ALGO_IDS.has(catId)` → `activeModel[catId] = pageId`
    - `paramValues[pageId] = paramsPerSlot[i]`（同样做长度校验 / 补齐）
  - 空槽跳过；`tile1Order` 保持槽位顺序、去重（同一 catId 出现两次时按最后一次的 activeModel 生效并 toast 警告）
  - 返回 `Tile1Preset { name, savedAt, tile1Order, activeModel, paramValues, commands }`

未知 `algoId`（不在两张表中）→ 视为致命错误，`toast.error` 并中止此文件。

### 3. `handleImportFile` 收尾

- 用 `rebuildPresetFromHex` 替换现在的 `makePresetFromHex`。
- 存入 localStorage 后：
  - 单条导入：`setSelected(name)` **并** 调用 `onLoad(preset)`——现在导入立刻就在设备+UI 同时生效。
  - 批量导入：只入库、不自动 load（保持不刷面板）。
- 删掉“Imported preset only replays commands — UI panels won't sync”这条 toast（已经会同步了）。

### 4. 保留 / 不动

- 导出（`buildHexCommands` + `minimalPreset`）逻辑不变，输出的仍然是精简 JSON。
- 本机 localStorage 里的完整 `Preset` 结构（`paramValues` / `tile1Order` / `activeModel` / `tile0Slots` / `commands` / mute wrap）保持不变，保证保存→加载往返 UI 完全还原。
- 串口发码顺序（mute → algo_select → enable → params → unmute）保持不变。
- 中文文件名处理保持。

---

## 交付

按你的偏好，改动打包成 `/mnt/documents/xmos-param-source.zip`，附文件列表；本地解压后跑：

```
bun install
bun run electron:pack:win
```

（无 ASIO，不需要 `electron:rebuild:asio`。）

## 待确认

1. Chain 里未知 `algoId`（例如未来固件加了新算法但这版 UI 没有对应页面）——是**整条预设拒收**，还是**空槽 + toast 警告继续导入**？我倾向前者，避免 UI/设备状态错位。

不会有新增了。

1. `paramValues` 字节数与 `page.knobs` 长度不一致时，是**拒收**还是**截断 / 补默认值 + toast**？我倾向后者（宽容），因为固件端可能微调参数数量。

固件不会微调参数量。
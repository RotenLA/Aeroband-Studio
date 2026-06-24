## 新 JSON 结构

```json
{
  "preset": {
    "name": "大混响",
    "commands": [
      "00 14 AA 3A 80 00 FF 4B 64 60 80",
      "01 00",
      "02 00",
      "03 00",
      "04 00"
    ]
  }
}
```

约定：
- `commands` 长度固定 = 该 tile 槽位数。Tile 0 = 5 行（slot 00–04），Tile 1 = 3 行（slot 00–02）。
- 每行按字节排列，空格分隔，每字节 **2 位大写 hex（uint8，0x00–0xFF）**：
  - 第 1 字节 = slot 索引
  - 第 2 字节 = algo_id（`00` 表示空槽 / 自动 bypass，行结束，无后续参数）
  - 第 3 字节起 = 该算法的参数序列（顺序与现行 `cmd_xmos_set_algo_params` 末尾一致）
- 不再写 tile 编号（由文件名 / scope 隐含）。
- 不再写 `cmd_xmos_set_gain_ctrl gain_in_x ...`：嵌入式自动做静音包裹。
- 不再写 `cmd_xmos_set_slot_enable …`：嵌入式按 algo_id 是否为 0 自动判定。
- 不再写 `cmd_xmos_set_slot_algo_select`：嵌入式从每行首字节 + algo_id 自行装配。

## uint8 → hex 转换

JS 内部数值仍是 0–255 整数，导出时统一格式化：

```ts
const hex = (n: number) => (n & 0xff).toString(16).toUpperCase().padStart(2, "0");
const line = [slot, algoId, ...params].map(hex).join(" ");
```

导入时按 `parseInt(token, 16)` 还原，越界 / 非法 token 直接拒收并 toast 报错。

## 改动范围（仅 `src/components/PresetBar.tsx`）

1. **新增 helpers**
   - `tile1` scope 对应 5 槽（UI 名 Tile 0），`tile0` scope 对应 3 槽（UI 名 Tile 1）。
   - `buildHexCommands(preset, scope)`：从 `preset.commands`（原 `cmd_xmos_*` 字符串数组）里挑出 `cmd_xmos_set_algo_params <tile> <slot> <algo> <p…>`，按 slot 索引归位；缺失的槽位补 `"<slot> 00"`。丢弃 `gain_ctrl`、`slot_enable`、`slot_algo_select` 行。
   - `parseHexCommands(lines, scope)`：长度校验 + 每行 hex 解析 → 还原为最少必要的 `cmd_xmos_*` 命令列表（`set_slot_algo_select` 汇总一条 + 每个非空槽位一条 `set_algo_params`），存入 `Preset.commands` 供本机回放，同时供 `localStorage` UI 还原（UI 仍会重置，发码顺序保持现状）。

2. **Export**
   - `handleExportSelected`：`downloadJSON({ preset: { name, commands: buildHexCommands(p, scope) } })`。
   - `handleExportAll`：`{ presets: [{ name, commands: buildHexCommands(p, scope) }, …] }`。
   - 文件名规则不变。

3. **Import**
   - 只识别 `{ preset:{ name, commands:string[] } }` 与 `{ presets:[…] }` 两种新最小格式。
   - 其它任何形态（旧 `kind:"xmos-preset"`、`.txt` 脚本、带 `cmd_xmos_` 前缀）一律 `toast.error("Unsupported preset format")`。
   - 解析成功后调用 `parseHexCommands` 还原 `commands`，写入 localStorage，并按现有逻辑触发 `onLoad`（UI 面板重置，仅回放命令）。

4. **清理**
   - 删除 `parseScriptText`、`presetToScript`、`decodePresetFromImport`、`decodeParamValues`、`decodeKey`、`PAGE_ID_TO_ALGO`、`downloadText` 等仅服务旧格式 / 脚本的代码。
   - 去掉文件 input 的 `.txt` accept。

## 不改动

- `src/routes/index.tsx` 里 `buildTile1Preset` / `buildTile0Preset` / `applyTile…Preset` 以及 `getMuteWrap` 全部保留，本机 localStorage 预设结构与 UI 还原行为不变。
- 串口实际发码顺序（mute→algo_select→enable→params→unmute）保持现状；新 JSON 只用于「跨设备 / 给嵌入式」交换。
- 中文文件名处理保持。

## 交付

按用户偏好：所有改动文件打包为 `/mnt/documents/xmos-param-source.zip`，附文件列表，本地解压后跑 `bun install` / `bun run electron:rebuild:asio` / `bun run electron:pack:win`。

## 待确认（如果 plan 通过前想调整）

- hex 是否要求**大写 2 位**？（计划按大写 2 位）
- slot 索引也用 hex（`00`–`04`）还是保留十进制（`0`–`4`）？（计划：统一 hex，保持「整行都是 uint8 字节」语义）

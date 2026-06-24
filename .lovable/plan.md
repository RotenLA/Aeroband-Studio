## 目标
将保存/导出的预设 JSON 精简为最小结构，只保留 `preset.name` 和 `preset.commands`，与图中示例一致。

## 新 JSON 结构
```json
{
  "preset": {
    "name": "大混响",
    "commands": [
      "cmd_xmos_set_gain_ctrl gain_in_1 0",
      "cmd_xmos_set_slot_algo_select 0 20 0 0 0 0",
      "...",
      "cmd_xmos_set_gain_ctrl gain_in_1 127"
    ]
  }
}
```
去掉：`kind`、`scope`、`version`、`savedAt`、`tile1Order` / `tile0Slots`、`paramValues`、`activeModel`、`muteIntroCmd`、`muteOutroCmd`。

## 改动（仅 `src/components/PresetBar.tsx`）

1. **Export（单个）**：`downloadJSON(filename, { preset: { name, commands } })`。
2. **Export All**：写成 `{ presets: [{ name, commands }, ...] }`，不再带 `kind/scope`。
3. **Import**：识别顺序
   - 新格式：对象含 `preset.commands` 或 `presets[].commands` → 直接读取 name + commands 入库；
   - 旧格式（`kind: "xmos-preset"` / `xmos-preset-bundle"`）：兼容保留；
   - `.txt` 脚本：保持现状。
   - 由于精简格式不带 scope，导入时不再做 scope 校验，按当前 PresetBar 所在 scope 入库。
4. **localStorage 内部存储保持不变**（仍保存 `tile1Order/paramValues/activeModel/commands` 等，便于本机加载时 UI 能完整还原）。仅"导出到文件"使用精简结构。
5. **加载精简 JSON 的行为**：与 `.txt` 导入一致——只回放 `commands`，UI 面板不会同步（toast 提示一次）。

## 不改动
- `src/routes/index.tsx` 中 `buildTile1Preset` / `buildTile0Preset` / `applyTile1Preset` 等逻辑不变；
- 下位机发码顺序不变；
- 中文文件名处理（已修复）保持。

## 文件
- `src/components/PresetBar.tsx`

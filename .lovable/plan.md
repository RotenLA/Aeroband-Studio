## 目标
让保存的预设脚本：(a) 只包含当前实际加载的模块；(b) 严格按 "静音 → 链路/启用 → 各 slot 参数 → 解除静音" 的顺序排列；(c) 导出为图2所示的扁平、按序编号的命令脚本（设备直接逐行下发）。

## 1. 只保留实际加载模块的参数（修 `src/routes/index.tsx`）

`buildTile1Preset`：当前会把所有 CHAIN_TILE 页的 paramValues 都塞进 subset。改成只收集 `tile1Order` 里出现的分类下、当前激活模型对应那一页的参数。

`buildTile0Preset`：只为 `tile0Slots[i] === true` 的 slot 收集对应页参数。

## 2. 在预设里直接存"命令序列"，并修正顺序（修 `PresetBar.tsx` + `index.tsx`）

新增字段 `commands: string[]`，由 `index.tsx` 在 `buildCurrent` 时按图2顺序构造：

Tile 0（chain，对应 scope `tile1`）：
```
1. cmd_xmos_set_gain_ctrl gain_in_1 0                 ← intro 必须第一
2. cmd_xmos_set_slot_algo_select 0 <a0> <a1> .. <a4>
3..7. cmd_xmos_set_slot_enable 0 <s> <0|1>            ← 5 个 slot 全列
8..  cmd_xmos_set_algo_params 0 <slot> <algoId> ...   ← 仅激活 slot
末.  cmd_xmos_set_gain_ctrl gain_in_1 <restore>       ← outro 必须最后
```

Tile 1（bus，对应 scope `tile0`）：
```
1. cmd_xmos_set_gain_ctrl gain_in_2 0
2. cmd_xmos_set_slot_algo_select 1 <BUS_SLOT_ALGOIDS...>
3..5. cmd_xmos_set_slot_enable 1 <s> <0|1>
6..  cmd_xmos_set_algo_params 1 <slot> <algoId> ...   ← 仅 enabled slot
末.  cmd_xmos_set_gain_ctrl gain_in_2 <restore>
```

`applyTile1Preset` / `applyTile0Preset` 改为：若 `preset.commands` 存在，直接 `for cmd of preset.commands { await send(cmd); await sleep(20) }`，不再走旧的"先清链路、推 params、再 outro"分支（旧逻辑保留作向后兼容：老预设没 `commands` 时走旧路径）。这样保证设备收到的顺序与脚本顺序一一对应、且 intro 永远第一、outro 永远最后。

`PresetBar.handleSave`：直接调用新签名的 `buildCurrent()`，它现在返回 `{ ...state, commands, muteIntroCmd, muteOutroCmd }`。旧的 `muteIntroCmd/muteOutroCmd` 字段保留（向后兼容/便于调试），但顺序权威来源改成 `commands`。

## 3. 导出格式：图2 的文本脚本（修 `PresetBar.tsx`）

- 当前 `Export` / `Export All` 输出 JSON。改为：导出 **`.txt`**，按图2格式：
  ```
  preset:<scope>_<name>
  0.<cmd0>
  1.<cmd1>
  ...
  ```
  `scope` 标签同样按 UI 上的"tile0/tile1"展示（注意 internal scope key 与 UI label 互换的历史映射，按 SCOPE_LABEL 取 `tile0` / `tile1`）。
- `Export All`：每个预设一个 `preset:` 段，段之间空一行，全部写入一个 `.txt`。
- `Import` 同时接受 `.txt`（按段解析行回填 commands + 推断 paramValues 不再必要——直接存 commands 即可加载）和老 `.json`（保留兼容）。
  - 加载 `.txt` 预设时，UI 侧的旋钮位置/链路顺序不会自动跟随（脚本里只有命令、没有结构化 state），仅向设备重放命令；如需 UI 同步，建议改用 JSON 导出。在 import toast 里提示这一点。

## 4. 技术细节小结

- 不改 `effects.ts` 的 `cmdSet*` 工具函数；命令构造全部走它们以保证字符串一致。
- `restore` 值仍取自 `localStorage("xmos.gainsMutes.v1")` 当前面板值（沿用上一版逻辑）。
- 保存时刻确定的 `commands` 是固定快照——后续面板再改参数不影响已保存预设，与"放到下位机存储"的语义一致。
- 不引入新依赖。

## 涉及文件
- `src/routes/index.tsx`：`buildTile1Preset` / `buildTile0Preset` 精简 + 拼 `commands`；`applyTile*Preset` 优先按 `commands` 重放。
- `src/components/PresetBar.tsx`：`Preset` 类型加 `commands?: string[]`；导出改 `.txt`（保留 JSON 作为可选）；导入兼容 `.txt` + `.json`。
- 无需改 `effects.ts` / `GainsMutesPanel.tsx` / `EffectStack.tsx`。

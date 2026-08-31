# 临时屏蔽串口回放中的清空段，仅保留 JSON 脚本清空便于验证

## 现状（已在源码中确认）

当前清空动作实际被执行了**两层**：

1. **App 主动串口回放**：点击预设时 `applyTile1Preset` / `applyTile0Preset` 调用 `replayCommands(preset.commands)`，而 `preset.commands`（由 `PresetBar.rebuildScript` 生成）开头就带清空段：
   - `cmd_xmos_set_slot_algo_select <tile> 0 0 0 0 0`
   - 每个槽位 `cmd_xmos_set_slot_enable <tile> <slot> 0`
2. **导出的 JSON 脚本**：`buildHexCommands` 在 hex 行前 N 行写入全零清空段（`00 00`、`01 00`…），供固件脚本引擎顺序执行。

也就是说，App 里点预设时，即使固件脚本的清空段没生效，也会被 App 回放的清 mask 盖住，无法验证脚本清空本身是否有效。

## 改动（临时验证开关，改动最小）

只改 `src/routes/index.tsx`：

1. 在 `replayCommands` 前加一个常量开关：
   ```ts
   // TEMP: 验证固件脚本清空段是否有效 —— 置 true 时 App 回放跳过清空段
   const SKIP_CLEAR_IN_REPLAY = true;
   ```
2. `replayCommands` 内增加过滤：当开关为 true 时，丢弃脚本开头的清空行——即跳过首个非清空命令之前的
   - `cmd_xmos_set_slot_algo_select <tile> 0 0 ...`（算法位全 0 的那一条）
   - `cmd_xmos_set_slot_enable <tile> <slot> 0`
   其余命令（mute intro、正式 algo_select、slot_enable 0/1、algo_params、mute outro）原样发送。
3. 导出的 JSON（`buildHexCommands` 的清空段）**不动**，仍是「清空 + 配置」两段。
4. 手动 `Clear Tile 0/1` 按钮、legacy 无 `commands[]` 的回退路径**不动**。

## 验证方式

- 开关置 `true`：App 点预设只发配置命令，不清空。此时在固件端跑导出的 JSON 脚本，单独观察脚本的清空段是否能让 AMP/CAB/DIST 单选正确复位。
- 验证完把 `SKIP_CLEAR_IN_REPLAY` 改回 `false`（或直接删除开关与过滤逻辑）即可恢复现状。

## 交付

改动打包为 `/mnt/documents/xmos-param-source.zip`，附文件列表；本地：

```
bun install
bun run electron:pack:win
```

# 预设加载前加入“清空并初始化”步骤

目标：预设按顺序执行时，先把当前 Tile 的所有槽位清空关闭，再写入新配置，避免 AMP / CAB / DIST 这类单选模块在切换预设时出现两个同时点亮的情况。Tile 0（5 槽）和 Tile 1（3 槽）各有自己的初始化段。

## JSON 格式变化

导出的 `commands` 变成两段，顺序执行：

```text
段一（清空）：每个槽位一行，算法位为 00
00 00
01 00
02 00
03 00
04 00        <- Tile 0 为 5 行，Tile 1 只有 3 行

段二（配置）：每个槽位一行，slot | algo | 参数字节…
00 20 40 3C 50 ...
01 00        <- 该槽位为空时仍写 00
02 15 7F 20 ...
```

结构仍是最小化的 `{ "name": ..., "commands": [...] }`，没有 tile 编号，行数从 N 变成 2N。

## 串口下发同步

点击预设直接下发时，也先发一遍清空再发配置：

1. `cmd_xmos_set_gain_ctrl`（对应 Tile 的输入增益置 0，静音）
2. `cmd_xmos_set_slot_algo_select <tile> 0 0 0 0 0`
3. 每个槽位 `cmd_xmos_set_slot_enable <tile> <slot> 0`
4. `cmd_xmos_set_slot_algo_select <tile> <新算法列表>`
5. 每个槽位 `cmd_xmos_set_slot_enable <tile> <slot> <0/1>`
6. 各非空槽位 `cmd_xmos_set_algo_params ...`
7. 恢复输入增益

## 导入兼容

- 新格式（2N 行）：识别并跳过前 N 行全零清空段，用后 N 行还原 UI。
- 旧格式（N 行）：继续支持，直接按现有逻辑解析。
- 行数既不是 N 也不是 2N，或清空段里算法位不为 0，则报错拒绝导入。

## 技术细节

- `src/components/PresetBar.tsx`：`buildHexCommands` 前置清空行；`parseHexCommands` 按行数判定新旧格式；`rebuildScript` 在头部插入清空指令序列。
- `src/routes/index.tsx`：加载预设的串口下发路径复用同一套“先清空后配置”的指令生成，UI 侧已有的 `withTilePagesReset` 复位逻辑保留不变。

# 对齐固件“标准刷新流程”

开发同学给的流程是（C 层函数）：

```text
关闭所有 slot enable → 清除所有 slot → 写参数 → 打开对应 slot enable
```

图里出现的是固件内部函数 `xmos_set_slot_enable / xmos_set_slot_clean`，不是串口命令名。
我们的 App 目前的顺序是：算法选择 → 打开使能 → 再写参数，和这个流程不一致，
而且没有“清除槽位”这一步（现有命令集里只有 algo_params / slot_enable / slot_algo_select / gain_ctrl / mute_ctrl）。

## 要改的地方

1. **切换预设、以及任何整体下发时，改成标准顺序**（Tile 0 五个槽、Tile 1 三个槽全部先关）：
   - 输入增益置 0（静音）
   - 每个槽位 `slot_enable = 0`
   - 每个槽位清除（命令名待确认，见下）
   - `slot_algo_select` 写入本预设算法映射
   - 每个非空槽位写 `set_algo_params`
   - 每个槽位按需 `slot_enable = 1`
   - 恢复输入增益

2. **单个模块的开关/换型（例如换 AMP 型号）也走同样的小流程**：先关该槽、清该槽、写参数、再开该槽。这正是之前 AMP/CAB 出现“开两个”的根因方向。

3. **导出的预设 JSON 不变**：仍然是每槽一行 `槽位 算法 参数…`，不再回退到清空段。清空由 App 下发顺序和固件负责。

## 需要你确认一件事

“清除槽位”的**串口命令名**。图里只有 C 函数 `xmos_set_slot_clean(tile, slot)`。
我会先按 `cmd_xmos_set_slot_clean <tile> <slot>` 实现，并放在一个常量里，
如果固件实际叫别的名字，改一行即可；如果固件根本没暴露这个命令，
把它去掉后其余顺序（先全关 → 写参数 → 再开）依然成立。

## 涉及文件

- `src/config/effects.ts`：新增 `cmdSetSlotClean`
- `src/routes/index.tsx`：预设加载、Clear Tile、单模块切换统一走新顺序
- `src/components/PresetBar.tsx`：导入回放脚本 `rebuildScript` 同步新顺序

## 交付

改动打包为 `/mnt/documents/xmos-param-source.zip`，附文件清单；本地：

```
bun install
bun run electron:pack:win
```

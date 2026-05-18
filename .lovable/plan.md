## 同事更新对照分析

### 一、算法枚举差异（最关键）

新版 `xmos_algo_id_t` 共 23 个算法（去掉 RES_ID 和 MAX）。和当前 `src/config/effects.ts` 里的 `EFFECT_PAGES` 比对：

**当前有、新枚举里已删除（需移除）**


| 当前 page id         | 当前 commandPrefix | 状态  |
| ------------------ | ---------------- | --- |
| `marshall_super_l` | CD1FB0906        | 枚举无 |
| `boss_bd2`         | CD1FB2004        | 枚举无 |
| `big_muff`         | CD1FB2204        | 枚举无 |
| `fuzzface`         | CD1FB2403        | 枚举无 |
| `guitar_eq1`       | CD1FB2107        | 枚举无 |
| `isp_ng`           | CD1FB1702        | 枚举无 |


→ 连带影响 `TILE1_ALGOS`：算法 `9 GuitarEQ`、`10 ISP_NG` 整个类别在新枚举里不存在，需要从 Tile1 算法选择栏移除。算法 `8 Dist` 下也只剩 `ts808 / mxr_dis_plus / vintage_proco_rat` 三种型号。

**新枚举里有、当前已存在的**：EQ、3band Comp（MULTIBAND_COMPRESSOR）、Chorus、Delay、VoxAC30、JCM800、FenderTwinReverb、MesaBoogie、DiezelCH4、TS808、Vox212、Mesa412、Marshall212、Marshall412、FenderTwinReverb212、Diezel412、MxrDisPlus、VintageProcoRat、Compressor、Reverb、Tremolo、AutoPan — 一一对得上，无需新增。

### 二、Tile 槽位数变化

`xmos-cmd.md` 注明：

- **tile0 槽位 0-4（共 5 个）**，当前 UI 只暴露 3 个（comp/EQ/reverb）。
- **tile1 槽位 0-2（共 3 个）**，当前 UI 的链路长度没有上限，可以堆任意多个算法。

→ 需要决定：

1. tile0 是否扩展到 5 个槽位？多出的两槽放什么算法？
2. tile1 是否限制信号链最多 3 个算法块？

### 三、命令协议是否切换

当前所有页面用 `CDxFB0xxx=` 这种前缀串口报文。同事提供的 `cmd_xmos_set_algo_params <tile> <slot> <algo> <p1> ...` 是**另一套 shell 命令**风格，参数顺序也变了（多了 `tile slot algo` 前缀，且 algo 用新枚举数字而不是命令前缀）。

→ 这是当前最大的不确定性，需要你确认（见下方问题）。

### 四、增益 / Mute 控制面板（图里那条信号链）

当前项目完全没有这部分 UI。新文档里有：

- `cmd_xmos_set_gain_ctrl <name> 0-127`：`gain_in_1..4`、`gain_out_1..4`、`gain_out_total`、`gain_usb_in`、`gain_link_out_1/2` 共 11 个增益
- `cmd_xmos_set_mute_ctrl <name> 0/1`：`mute_1..4` 共 4 个静音
- 信号流图：I2S1-4 In → 链路1/2 → USB_Audio → Mute1-4 → I2S1-4 Out

→ 可以加一个独立的 "Gains & Mutes" 面板（建议放在顶部 ConnectionBar 旁边或单独 Tab），把这 11+4 个控件画出来。

---

## 待你确认的问题

1. **命令协议**：保留现有 `CDxFB0xxx=` 报文（之前固件能识别），还是切换到 `cmd_xmos_set_algo_params <tile> <slot> <algo> ...` shell 命令？这影响 buildCommand 和所有预设的兼容性。
2. **tile0 扩 5 槽**：要不要扩？扩了的话 slot 3/4 跑什么算法（同样从新枚举里选）？
3. **tile1 限 3 槽**：UI 是否硬限制最多 3 个算法块（超出禁止添加）？
4. **Gain/Mute 面板**：要做吗？做的话放顶部还是新开一个 Tab？

回完这 4 个问题我就开实现，给你新的源码 zip。

回答：

1. 命令协议：切换新的shell命令，不用管之前的预设；
2. 待确认的第2和第3点，现在是反过来了，tile0是原来的tile1，tile1是原来的tile0，所以才是现在tile0是5个槽位，tile1是三个槽位，这里没疑问了吧？
3. 做，新开一个tab。
  &nbsp;
# 修复发码协议（对齐嵌入式日志）

## 问题根因

当前实现走的是 `cmd_xmos_set_slot_algo_select`（一次性下发 5 槽路由表）+ `cmd_xmos_set_slot_enable`，但嵌入式实际工作流程是**每槽分别 `cmd_xmos_set_algo_def`（装载默认值，把算法绑到该槽）再 `cmd_xmos_set_slot_enable 1`**。少了 `set_algo_def`，固件没把算法"挂"上 slot，后续 `set_algo_params` 都被忽略；Gain/Mute 不响应大概率是同一会话里前面的命令报错后 shell 处于错误状态（名字本身用户确认正确）。

`cmd_xmos_set_algo_params <tile> <slot> <algo> <p0..pN>` 当前签名**保留**（已对）。

## 改动清单

### 1. `src/config/effects.ts`
- 新增 `cmdSetAlgoDef(tile, slot, algoId)` → `"cmd_xmos_set_algo_def {t} {s} {algo}"`。
- 删除 `cmdSetSlotAlgoSelect` 的所有引用（函数可保留导出但不再调用），改用 def。

### 2. `src/routes/index.tsx` — chain（tile 0）增/删/换/排序
- **加一个新 chain 槽**（`handleSetTile1Order` 检测 `added`）：对新增槽位 slot 顺序发  
  `set_algo_def(0, slot, algoId)` → `set_slot_enable(0, slot, 1)` → （若有保留参数）`set_algo_params(...)`。
- **删/缩短**：对被移除的尾部槽位发 `set_slot_enable(0, slot, 0)`。
- **重排**：凡是槽位上的 algoId 变了的，重发 `set_algo_def + set_slot_enable 1 + set_algo_params`。最稳妥做法：把变化前后做 diff，只对受影响的槽重发；实现上先做"重排=按新顺序重新 def 每个占用槽"的简化版。
- **互斥模型切换**（Amp/Cab/Dist 在同一槽换型号）：直接 `set_algo_def(0, slot, newAlgo)` → `set_slot_enable(0, slot, 1)` → `set_algo_params(0, slot, newAlgo, params)`。删掉现在那套"给旧模型发 OFF + 重推 slot_algo_select"的 dance；保留 UI 层的 activeModel 状态。

### 3. `src/routes/index.tsx` — bus（tile 1，固定 Comp/EQ/Reverb）
- 启用某个 bus 槽：`set_algo_def(1, slot, BUS_SLOT_ALGOIDS[slot])` → `set_slot_enable(1, slot, 1)` → 立即发一次当前 `set_algo_params`。
- 禁用：`set_slot_enable(1, slot, 0)`。
- `pushBus` 中删除 `cmdSetSlotAlgoSelect(BUS_TILE, …)` 那行。

### 4. 预设加载 `applyTile1Preset` / `applyTile0Preset`
- 清空阶段：对所有 5/3 槽发 `set_slot_enable 0`。
- 装载阶段：按新顺序对每个占用槽 `set_algo_def → set_slot_enable 1 → set_algo_params`。删除 `pushChain` 里的 `cmdSetSlotAlgoSelect`。
- 互斥模型的 OFF 同步循环可以删了（不再需要"提前关闭旧 algo"，因为 def 已经把当前算法绑死了）。

### 5. `EffectStack.tsx` — `switchExclusiveModel`
- 简化为：def 新算法 → enable 1 → 发当前参数；不再用 ON/OFF 旋钮发 dummy 帧。保留旋钮的 UI 显示语义。

### 6. `GainsMutesPanel.tsx`
- 名称已确认正确，**不改命令**。仅保险起见：在 reset/load 之间加 `await sleep(5)` 避免 shell 来不及解析下一条（同 effects 里现有节流一致）。

### 7. 不动的
- `cmdSetAlgoParams` 签名、 串口 `\r\n` 终止符、Electron 主进程串口选择、UI 布局。

## 时序与节流
每条 shell 命令之间保持 ~20-40ms 间隔（沿用现有 `sleep`），def→enable→params 是同一槽内的强依赖串行链。

## 交付
按你的偏好：所有改动文件打包成 `/mnt/documents/xmos-param-source.zip`，附文件清单。本地解压后  
`bun install` → `bun run electron:pack:win`（这个工程不需要 ASIO，跳过 rebuild 步骤）。

## 关于"哪种更稳"
**强烈建议走 def→enable→params 这一套**：每槽是独立事务，加/删/换互不影响；嵌入式日志里 `xmos algo read param payload` 的前 3 字节就是 `tile/slot/algo`，证明固件内部就是按 def 时绑定的 algo 来路由 params 的——不先 def，slot 上根本没有 algo 句柄，params 自然丢弃。`set_slot_algo_select` 批量路由表更像是为预设场景设计的"原子切换"，调试/手动操作时反而更脆（一字段错全表失效），现在用户答的"弃用"是对的。

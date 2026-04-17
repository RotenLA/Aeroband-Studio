

## 网页版 XMOS 串口控制台

把那份 974 行的 MATLAB GUI 完整搬到浏览器里，用 **Web Serial API** 直接连板子（115200 波特率），所有效果算法、旋钮、命令格式 1:1 复刻，行为和 MATLAB 版一模一样。

### 工作原理
- 用户点"连接串口"按钮 → 浏览器弹窗选择 USB 串口 → 网页和板子建立连接
- 转动任意旋钮 → 立即拼出命令字符串（如 `CD0FB0009=170 58 128 0 255 128 0 96 128\r\n`） → 通过串口发送
- 接收板子返回的响应，显示在底部日志里
- ⚠️ **要求**：Chrome / Edge / Opera 桌面版（Web Serial API 不支持 Safari/Firefox/手机浏览器）

### 页面结构（单页应用 `/`）
1. **顶部连接条**
   - 选择波特率（默认 115200，可切 230400）
   - 「连接 / 断开」按钮，显示当前连接状态
   - 「全局算法开关」面板：能发送 `CD0ABEF…` / `CD1ABEF…` 这类总开关命令（对应同事说的"先发开算法命令"那一步）

2. **31 个标签页**（精确还原原脚本）
   - **EQ_T0 / EQ_T1**：分 LOW / MID / HIGH 三个分组卡片，每个旋钮带物理量显示（Hz / dB / 类型名）—— 严格复刻 `update_EQ_value` 里的 `mapLinear`、`mapLowType`、`mapHighType`、`mapRollOff`
   - **3bandComp_T0**：分 GLOBAL / LOW BAND / MID BAND / HIGH BAND 四个分组，旋钮显示 Threshold(dB)、Ratio、Attack、Release 等物理量
   - **Reverb / Chorus / Delay / VoxAC30 / FenderTwinReverb / MarshallJCM800 / MesaBoogie / DiezelCH4 / MarshallSuperL / Ts808 / Vox212 / Reverb_T1 / Mesa412 / Marshall212 / Marshall412 / FenderTwinRev212 / Diezel412 / ISP_NG / MxrDisPlus / Vintage_ProcoRat / Boss BD-2 / GuitarEQ1 / BigMuff / Compressor / Fuzzface / Tremolo / AutoPan**：每页一组旋钮，名字、初始值、命令前缀（`CD0FB…` / `CD1FB…`）和 .m 里完全一致
   - 每个旋钮都是 0–255 范围，转动时实时更新页面缓存数组并发送整组数值

3. **底部命令日志面板**
   - 显示「发送 → 命令字符串」和「接收 ← 板子响应」
   - 可清空、可复制

### 复刻细节
- 旋钮控件用 `react-rotary-knob` 或自己用 SVG 实现一个圆形旋钮（支持鼠标拖动 + 滚轮 + 双击重置）
- 所有命令前缀、初始值、旋钮名称从 .m 文件 1:1 提取，保存为一份 `effects-config.ts` 配置数组
- 命令拼接逻辑：`commandPrefix + values.join(' ')` + `\r\n`（CRLF 终止符，对应原脚本 `configureTerminator(s, "CR/LF")`）

### 离线模式（无串口时）
- 没连串口也能转旋钮，命令字符串照样拼出来显示在日志里 → 方便你在没板子时看每一步会发什么

### 设计风格
- 深色硬件控制台风格（黑底 + 琥珀色/绿色旋钮指示灯），类似真实音频设备前面板
- 紧凑布局、等宽字体显示命令日志

### 还需要你确认 1 件事
我直接按 .m 里的默认值和命令前缀照搬。如果之后发现某条命令前缀对不上你板子上跑的固件，告诉我具体哪个标签页、应该改成什么，我改配置文件就行。


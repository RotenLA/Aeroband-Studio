# Aeroband Studio 1.6.5 — 通信身份回退

默认发送 Source 恢复 TEST_PC 0x0B。MCU Target 0x02、XMOS Target 0x0A 不变；仍兼容发往 0x01 的回复与报告，保留精确 OP/CMD/序号匹配。

继续停用四秒 OP05/CMD09 探测。RX 解码、通知解析、REQ_ACK、踏板音色联动与回读流程不变。

用户在 1.6.4 实测截图中看到 MCU 回复及 XMOS 超时。本版按要求撤销 APP 身份试验；这不证明 XMOS 固件仅接受某一种身份，也不能保证主动上报恢复。

包内完整 JUCE/WebView2、更新后的离线界面及源码。Windows 用 build.bat，macOS/Linux 用 build.sh，结果输出 dist/。无需 Bun 即可编译已打包界面，但需要 CMake 和 C++ 工具链。

请在同一硬件与固件上重连本版，确认 TX 第四字节为 0B，再检查 XMOS 槽位回读、踏板换音色及琴端调整。Windows/macOS 编译和真实硬件通信仍需本地验证。
# XMOS Console — JUCE + CMake

与 Offline Sound Studio 同样采用 JUCE 8 原生窗口 + 内嵌网页界面 + 原生串口。不是 Electron，没有 ASIO、音频驱动或插件。

## 本地打包
- Windows：安装 Visual Studio 2022 的“使用 C++ 的桌面开发”和 CMake 3.22+，双击 build.bat。输出 dist/XmosConsole.exe。
- Windows 运行需要 Microsoft Edge WebView2 Runtime（现代 Windows 通常已安装）。包内含 WebView2 SDK，SDK 不等于 Runtime。
- macOS：安装 Xcode 命令行工具和 CMake，运行 ./build.sh。输出 dist/ 下的应用。
- Linux：安装 CMake、C++工具链、pkg-config、libwebkit2gtk-4.1-dev、libgtk-3-dev、libasound2-dev、libx11-dev、libxrandr-dev、libxinerama-dev、libxcursor-dev、libfreetype6-dev，然后 ./build.sh。

交付包含完整 third_party/JUCE、third_party/webview2 和预编译 ui，无需 bun 即可编译桌面端。需要改界面时，在附带的 web-source 目录 bun install，然后运行 native/tools/build-ui 脚本。

## 协议
默认 921600，8N1，无流控。所有协议处理在共享界面协议引擎执行，C++只处理原始字节串口，不重复维护第二份协议实现。
AG02 帧头12字节、长度小端；OP=04、APP源ID=01、XMOS目标ID=0A。CRC8 poly=07，init/xorout=00，不反射；文档多个例帧验证通过。
连接后自动读取双Tile算法映射、参数、使能及Gain/Mute。写指令等待成功ACK；超时/错误中止当前刷新，不盲目重发。
加载预设：全部关闭 → 全部清除 → 映射 → 参数 → 开启已用槽。预设JSON保留槽位十六进制行，不写入5A5A帧；新增tile字段，设备导出可带enabled数组。旧JSON继续按所选Tile导入。
“导出设备预设”导出最近一次完整反读快照，修改硬件后请重新读取。未支持算法仍保留原始快照，但不会假装可编辑。

## 验证范围
协议与模拟串口测试不等于真实设备验证。尚需在板子确认：目标ID直连/转发路由，slot select对使能的副作用，以及Tile1映射仍固定返回5字节。协议表写明5字节，本程序据此执行。
JUCE许可证见 third_party/JUCE/LICENSE.md；分发前请确认符合JUCE商业许可或AGPL条款。

本次检查：10项协议测试通过；模拟Web Serial完成“连接→自动反读→导入轻过载1→ACK顺序下发→再次反读→JSON导出逐字节一致”；模拟JUCE桥完成“串口选择→连接→反读”。C++已用JUCE头文件通过语法检查。此沙盒没有Windows/MSVC或完整Linux GUI开发依赖，未完成原生链接及真实板子联调；请本地build.bat编译后联调。

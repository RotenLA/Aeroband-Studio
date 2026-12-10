# Aeroband Studio — JUCE + CMake

与 Offline Sound Studio 同样采用 JUCE 8 原生窗口 + 内嵌网页界面 + 原生串口。不是 Electron，没有 ASIO、音频驱动或插件。

## 本地打包
- Windows：安装 Visual Studio 2022 的“使用 C++ 的桌面开发”和 CMake 3.22+，双击 build.bat。输出 dist/Aeroband Studio.exe。
- Windows 运行需要 Microsoft Edge WebView2 Runtime（现代 Windows 通常已安装）。包内含 WebView2 SDK，SDK 不等于 Runtime。
- macOS：安装 Xcode 命令行工具和 CMake，运行 ./build.sh。输出 dist/ 下的应用。
- Linux：安装 CMake、C++工具链、pkg-config、libwebkit2gtk-4.1-dev、libgtk-3-dev、libasound2-dev、libx11-dev、libxrandr-dev、libxinerama-dev、libxcursor-dev、libfreetype6-dev，然后 ./build.sh。

交付包含完整 third_party/JUCE、third_party/webview2 和预编译 ui，无需 bun 即可编译桌面端。需要改界面时，在附带的 web-source 目录 bun install，然后运行 native/tools/build-ui 脚本。

## 协议
默认 921600，8N1，无流控。所有协议处理在共享界面协议引擎执行，C++只处理原始字节串口，不重复维护第二份协议实现。
AG02 帧头12字节、长度小端；APP源ID=01、MCU目标ID=02。FX及Gain使用OP=03，资源会话使用OP=12；绝不发送OP=04。CRC8 poly=07，init/xorout=00，不反射。
Tile 0固定0x22原始25字节：slot(1B)+algo_id(u32 LE)+参数(20B)，回读0x23，刷新0x24。Tile 1保持0x70/0x71/0x7C，Gain保持0x78/0x79；0x03未定义Mute命令，跳过并记录日志。
连接后自动反读；首次Tile 0访问前发送OP=12/CMD=20的START，等待ACK成功后才读写。载荷[inst_id=0, action, scene=0(USE), 非零session_id]。同一连接复用会话、串行保活，断开时END1(3)→END2(0)。正常USE场景不发RESTORE，以免恢复覆盖正在使用的配置。
保活间隔暂设3000ms，这是上位机默认值，协议表未给固件会话超时时间，需真机确认。保活失败停止定时器并提示，下次主动访问重新建立会话；不自动重发槽位写入。
旋钮调整发送变化槽位完整配置后刷新；预设加载对目标Tile整槽写入，关闭槽位用algo=0，最后刷新，输入增益仍包裹恢复。预设JSON不持久化会话ID、事务ID或CRC；旧JSON继续兼容。
“导出设备预设”导出最近一次完整反读快照，修改硬件后请重新读取。未支持算法仍保留原始快照，但不会假装可编辑。

## 验证范围
协议与模拟串口测试不等于真实设备验证。需真机确认资源会话START、KEEPALIVE、END1/END2的实际行为及超时时间，特别是建立会话后的Tile 0写入是否收到ACK=00。
JUCE许可证见 third_party/JUCE/LICENSE.md；分发前请确认符合JUCE商业许可或AGPL条款。

此沙盒没有Windows/MSVC环境，未完成原生链接及真实板子联调；请本地build.bat编译后测试。网页与JUCE均使用同一会话引擎，不依赖ASIO。

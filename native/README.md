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
Tile 0使用0x22：slot(1B)+algo_id(u8)+参数(20B)，共22B；回读0x23，固件自动刷新，不额外发0x24。Tile 1保持0x70/0x71/0x7C，Gain保持0x78/0x79。
每个Tile 0编辑批次为同一非零ID的USE会话 START → 0x22… → END1 → END2，再轮换ID；读取不START，不发送KEEPALIVE或RESTORE。STORE沿用IMPORT会话的官方时序。
连接先下发当前琴身场景：全局MIDI → 敲击区1~3 → 力度限制/统一刷新 → 108B RAPR曲线包，再保留原效果器读取流程；不在连接时重置效果链。
普通指令等待ACK后保护25ms，分区额外30ms，刷新后60ms，曲线前50ms/后80ms，连接首发前150ms。这是保守软件保护值，非固件保证的执行耗时。所有场景与曲线操作共享效果器/STORE队列，失败停止余下步骤，断开取消排队内容。
曲线为单向包，无GET/ACK，日志“已发送”不代表硬件回读确认；已收到的普通ACK表示固件应答，不保证场景可回读。
吉他场景/踏板模板保存在本机，独立于效果器预设。首次使用用户指定初始配置，之后连接下发本机当前场景。旧多功能踏板配置只保留首个有效功能，F强制测速。

## 验证范围
88项规则/协议测试通过；离线界面四种桌面尺寸展开/收回检查通过；模拟原生串口验证22条琴身指令+曲线顺序及初始化五槽位清空。
没有Windows/macOS原生编译环境或真琴，未验证原生二进制、实际硬件处理速度与声音结果；请本地编译后联调。
JUCE许可证见 third_party/JUCE/LICENSE.md；分发前请确认符合JUCE商业许可或AGPL条款。

此沙盒没有Windows/MSVC环境，未完成原生链接及真实板子联调；请本地build.bat编译后测试。网页与JUCE均使用同一会话引擎，不依赖ASIO。

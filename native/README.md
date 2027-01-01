# Aeroband Studio — JUCE + CMake

与 Offline Sound Studio 同样采用 JUCE 8 原生窗口 + 内嵌网页界面 + 原生串口。不是 Electron，没有 ASIO、音频驱动或插件。

## 本地打包
- Windows：安装 Visual Studio 2022 的“使用 C++ 的桌面开发”和 CMake 3.22+，双击 build.bat。输出 dist/Aeroband Studio.exe。
- Windows 运行需要 Microsoft Edge WebView2 Runtime（现代 Windows 通常已安装）。包内含 WebView2 SDK，SDK 不等于 Runtime。
- macOS：安装 Xcode 命令行工具和 CMake，运行 ./build.sh。输出 dist/ 下的应用，可在 macOS 13 及以上的 Apple 芯片与 Intel Mac 上运行（macOS 13 需已更新到 13.3 以上，即 Safari 16.4+）。只编一种架构：MACOS_ARCHS=arm64 ./build.sh。
- Linux：安装 CMake、C++工具链、pkg-config、libwebkit2gtk-4.1-dev、libgtk-3-dev、libasound2-dev、libx11-dev、libxrandr-dev、libxinerama-dev、libxcursor-dev、libfreetype6-dev，然后 ./build.sh。

交付包含完整 third_party/JUCE、third_party/webview2 和预编译 ui，无需 bun 即可编译桌面端。需要改界面时，在附带的 web-source 目录 bun install，然后运行 native/tools/build-ui 脚本。

## 协议
默认 921600，8N1，无流控。所有协议处理在共享界面协议引擎执行，C++只处理原始字节串口，不重复维护第二份协议实现。
AG02 帧头12字节、长度小端；USB CDC主机源ID=0B、MCU目标ID=02。FX及Gain使用OP=03，资源会话使用OP=12；绝不发送OP=04。CRC8 poly=07，init/xorout=00，不反射。
Tile 0使用0x22：slot(1B)+algo_id(u8)+参数(20B)，共22B；回读0x23，固件自动刷新，不额外发0x24。Tile 1保持0x70/0x71/0x7C，Gain保持0x78/0x79。
每个Tile 0编辑批次提交完整五槽状态，为同一非零ID的USE会话 START → 五个0x22 → END1 → END2，再轮换ID；50ms合并尚未发送的更新，不打断已经开始的事务；读取不START，不发送KEEPALIVE或RESTORE。STORE沿用IMPORT会话的官方时序。
连接仅GET读取琴身、BPM、音色和效果链，不下发初始配置。断开1500ms退场后只复位软件运行状态。
普通指令等待ACK后保护25ms，分区额外30ms，刷新后60ms，曲线前50ms/后80ms，连接首发前150ms。这是保守软件保护值，非固件保证的执行耗时。所有场景与曲线操作共享效果器/STORE队列，失败停止余下步骤，断开取消排队内容。
曲线为单向包，无GET/ACK，日志“已发送”不代表硬件回读确认；已收到的普通ACK表示固件应答，不保证场景可回读。
吉他场景/踏板模板保存在本机，独立于效果器预设。首次使用用户指定初始配置，场景仅主动应用时下发。旧多功能踏板配置只保留首个有效功能，F强制测速。

## 验证范围
171项规则/协议测试通过。1.3.15起，除正在等待的应答外，硬件发来的所有帧都交给实时上报解析；未识别的上报以原始HEX写入通讯日志。详见RELEASE-1.3.15.md。1.3.16增加五风格各十碟的立式黑胶播放器测试界面，试听仅为本地合成短循环，详见RELEASE-1.3.16.md。1.3.17调整全盘封面、中心编号、通透面壳与粉笔文字，详见RELEASE-1.3.17.md。
没有Windows/macOS原生编译环境或真琴，未验证原生二进制、实际硬件处理速度与声音结果；请本地编译后联调。
JUCE许可证见 third_party/JUCE/LICENSE.md；分发前请确认符合JUCE商业许可或AGPL条款。

此沙盒没有Windows/MSVC环境，未完成原生链接及真实板子联调；请本地build.bat编译后测试。网页与JUCE均使用同一会话引擎，不依赖ASIO。

1.3.19：MIDI OUT 与墙面修复已加入；真实鼓素材与播放调度尚未接通，详见 RELEASE-1.3.19.md。

1.7.9：串口接收改为原生线程读取并推送（serialData / serialClosed 事件，带连接编号），界面不再轮询；断开原因写入通讯日志，详见 RELEASE-1.7.9.md。

1.8.0：macOS 最低 13、双架构通用包；新增本地诊断日志（macOS ~/Library/Logs/AerobandStudio，Windows %APPDATA%\AerobandStudio\logs，单卷 50MB、共 20 卷），详见 RELEASE-1.8.0.md。

1.9.5：接通选碟临时加载、创作整体试弹/本地保存/1–30槽Flash写入、软件高位ID反向同步与控制A硬件鼓机开关。当前验证范围以 RELEASE-1.9.5.md 为准，上面的旧测试数量为历史记录。

1.9.6：修正记录时间排序、独立FILL、各拍号HALF_RHY、150001起编号及旧ID兼容、新手03/43鼓开关。验证范围见RELEASE-1.9.6.md。

1.9.8：鼓机500行上限、声部2试听音色、力度曲线模式切换下发。验证范围见RELEASE-1.9.8.md。
1.9.9：创作空音色置灰静音、显示当前碟片名，补流行/摇滚/民谣三张新手风格包。验证范围见RELEASE-1.9.9.md。

1.9.10：内置碟片和创作生成尾奏第二小节仅首拍底鼓+镲收尾。验证范围见RELEASE-1.9.10.md。

1.9.11：现有铭牌三连击打开无声金属点阵小游戏，串口指板移动、拨弦发射、下扫5秒大招。见RELEASE-1.9.11.md。

1.9.12：琴弦曲线改为新版AG02参数，连接/开窗回读，默认0ms/50/杂音屏蔽关；新增杂音屏蔽开关。见RELEASE-1.9.12.md。

1.9.13：止音丝屏蔽、拍弦灵敏度1~100；锁定100%缩放，主画面完整适配，所有窗口自动移位与内部滚动。见RELEASE-1.9.13.md。

1.9.14：浮窗优先按完整内容自动移位，仅真正超高时滚动。见RELEASE-1.9.14.md。

1.9.16：连接设置内新增整机固件升级（OP 0x0F），升级窗锁定。见RELEASE-1.9.15.md。

## Dream 音源升级（1.9.16）
连接设置最下方。Windows 使用系统自带 WinUSB，macOS 使用 IOKit，均无需额外驱动库。写入前请关闭原厂 DREAM-Programmer。通讯测试：`g++ -std=c++17 -ISource tests/dream_rpc_test.cpp Source/DreamRpc.cpp -o dream_rpc_test`。
1.9.17：修复 Dream 接口第二次打开超时，见 RELEASE-1.9.17.md。
1.9.18：内置离线字体、优化连接进度绘制，见 RELEASE-1.9.18.md。

1.9.19：仅缩小中文琴头、指板一键和弦及基础/高级模式文字，见 RELEASE-1.9.19.md。

2.0.0：和弦轨抽屉右侧标题改为“和弦轨 / Chord track”（保留双语切换），重新打包离线界面，见 RELEASE-2.0.0.md。

2.1.0：取消 MIDI 输出，试听改由琴播放，内置出厂预设，见 RELEASE-2.1.0.md。

2.1.1：修正出厂效果数值缩放，见 RELEASE-2.1.1.md。

2.1.2：风格包试听修复、声部2音质扩展、新手模式音色卡片跟随声部1，见 RELEASE-2.1.2.md。

2.1.3：APP 0x01 身份试验、精简单声部试听、默认发送贝斯音色、生成同步BPM、打开日志文件夹，见 RELEASE-2.1.3.md。

2.1.4：USB通讯身份恢复 TEST_PC 0x0B，保留2.1.3其他改动，见 RELEASE-2.1.4.md。

2.1.5：进阶模式力度曲线预设改为新手/真实指弹/真实拨片三套六弦独立曲线，移除原预设与 ALL 选项，见 RELEASE-2.1.5.md。

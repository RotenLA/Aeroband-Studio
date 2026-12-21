# 1.8.0 macOS 13+ 适配与本地诊断日志（协议、指令时序、伴奏与界面均未改）

## 一、macOS 13 及以上
- 此前工程没有指定最低系统版本，编译器默认以“编译这台 Mac 的系统版本”为最低要求。在 macOS 27 上编出来的包，系统版本更低的 Mac 会直接拒绝启动。这是工程里查实的缺陷；同事那台 macOS 15 是否只有这一个原因，需要用新包实测确认。
- 现在固定最低 macOS 13.0，并同时编入 Apple 芯片（arm64）与 Intel（x86_64）。build.sh 结束时会打印实际架构与最低系统，应看到 `arm64 x86_64` 和 `13.0`。
- 双架构编译时间约为原来的两倍。只给自己用可以：`MACOS_ARCHS=arm64 ./build.sh`。
- build.sh 每次会删除 build/CMakeCache.txt（旧缓存会保留旧的最低系统与架构），并对整个 .app 做本机签名（ad-hoc）。这不是苹果开发者签名：拷到别的 Mac 仍可能提示“已损坏/无法验证开发者”，在那台 Mac 执行一次 `xattr -cr "/Applications/Aeroband Studio.app"`（路径换成实际位置）。要彻底免除需要 Apple Developer ID 签名加公证，本版未做。
- 界面在 macOS 上运行于系统自带 WebKit。离线界面的编译目标加入 Safari 16.4，因此 macOS 13 需已更新到 13.3 以上；Windows 仍是 Chromium 目标。
- Windows 构建方式未变。

## 二、本地诊断日志
位置：
- macOS：`~/Library/Logs/AerobandStudio/`
- Windows：`%APPDATA%\AerobandStudio\logs\`
- Linux：`~/.config/AerobandStudio/logs/`

文件：`diagnostic.log` 为当前卷，写满 50MB 后变成 `diagnostic.1.log`，依次后移，最多 20 卷（约 1GB），最旧的一卷被删除。重启软件接着当前卷续写。

每行格式：`[2026-12-21 08:19:03.123] [标签] 内容`

| 标签 | 内容 |
| --- | --- |
| APP | 启动（版本、系统、机型、CPU、运行架构、日志目录）、退出 |
| SERIAL | 打开（端口、波特率、连接编号）、打开失败、主动关闭、意外断开及原因、写失败 |
| TX / RX | 串口原始字节（十六进制），由原生层在真正收发处记录 |
| MIDI | MIDI IN / OUT 端口打开、关闭、打开失败 |
| MIDI-IN | 收到的 MIDI IN 消息（十六进制） |
| UI | 界面内核版本（启动时一行）、界面未捕获错误、通讯日志里除原始帧以外的行（超时、解码后的上报、同步结果等） |
| LOG | 磁盘跟不上而未写入的行数（正常不会出现） |

不记录的内容：MIDI OUT 发出的音符（伴奏播放时量很大，会冲掉有用信息），预设与场景内容。日志只在本机，不上传。

写盘由独立后台线程完成，收发线程只把一行文字放进内存队列（上限 16MB，超出则丢弃并计数），磁盘慢或目录不可写都不会拖慢串口与 MIDI，也不会让软件报错。

## 三、让助手直接读日志（本地 MCP）
1. 电脑安装 Node.js 18 以上。
2. Lovable 桌面端：左侧 Connectors → All connectors → Local MCPs → Custom → Add server。
3. 添加官方文件系统服务，只授权日志目录：
   - macOS：`npx -y @modelcontextprotocol/server-filesystem "/Users/你的用户名/Library/Logs/AerobandStudio"`
   - Windows：`npx -y @modelcontextprotocol/server-filesystem "C:\Users\你的用户名\AppData\Roaming\AerobandStudio\logs"`
4. 先运行一次 1.8.0 让目录生成，再添加；之后出问题时说“读一下本地日志”即可。
没有配置 MCP 时，把 diagnostic.log 直接发过来同样可用。

## 验证范围
- 规则测试全部通过（新增 3 项：浏览器里不记录、桌面端转发并限长、界面错误转发）。
- 日志模块在 Linux 上实测：分卷与卷数上限、行不乱序不截断、重启续写、8 线程并发 16000 行完整、目录不可写时不报错不阻塞、中文路径。测试源码在 tests/diaglog_test.cpp。
- 界面联调（模拟原生宿主，开发版与离线包）：连接、意外断开原因进入诊断行且只一次、界面不重复转发原始帧。
- Main.cpp 已对照 JUCE 8.0.6 头文件做语法检查。
- 未验证：macOS / Windows 实机编译与链接、通用包在 macOS 13~15 上实际启动、Windows 中文用户名路径下的日志写入、真琴联调。build.sh 的 lipo / otool / codesign 步骤也未在 Mac 上运行过。
